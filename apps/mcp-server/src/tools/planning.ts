import type { McpServer } from '@modelcontextprotocol/server';
import { weekdayShort } from '@trip-planner/i18n';
import { acceptBrief, briefText, evaluateTraps } from '@trip-planner/onboarding';
import {
  activeModules,
  Day,
  describeIssues,
  fieldValue,
  formatProblems,
  MODULES,
  Module,
  type ModuleDefinition,
  Source,
  Theme,
  TripDocument,
  type TripDocumentInput,
  type ValidationProblem,
} from '@trip-planner/schema';
import { z } from 'zod';
import { assemble, defaultMeta, suggestTheme, trapChecklist } from '../assemble.ts';
import { cluster, travelMinutes } from '../geo/distance.ts';
import type { Draft, Trip } from '../store/types.ts';
import { fail, ok, type ToolEnv, TripId, withNextStep, withTrip } from './common.ts';
import { buildPreview } from './preview.ts';

export interface Checked {
  doc: TripDocumentInput | null;
  problems: ValidationProblem[];
  text: string;
}

/** Assembles the trip from its saved pieces and validates the whole document. */
export async function checkTrip(env: ToolEnv, trip: Trip): Promise<Checked> {
  const [places, inspirations] = await Promise.all([
    env.repo.listPlaces(trip.id),
    env.repo.listInspirations(trip.id),
  ]);
  const doc = assemble(trip, places, inspirations);
  if (!doc) {
    const p = { path: 'brief.dates', message: 'The brief has no exact trip dates (start and end)' };
    return { doc: null, problems: [p], text: formatProblems([p]) };
  }
  const r = TripDocument.safeParse(doc);
  if (r.success) return { doc, problems: [], text: '' };
  const problems = describeIssues(TripDocument, r.error, doc);
  return { doc, problems, text: formatProblems(problems, r.error.issues.length) };
}

const MetaPatch = z
  .object({
    title: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .optional()
      .describe('Short, e.g. "Kronplatz 2027". Default: destination + year.'),
    subtitle: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .optional()
      .describe('Dates, party and how you travel, e.g. "13–20 February · 4 people · by car from Poznań".'),
    timezone: z.string().max(64).optional(),
  })
  .optional();

const TabOverride = z
  .object({
    label: z.string().trim().min(1).max(12).optional(),
    eyebrow: z.string().trim().min(1).max(32).optional(),
    title: z.string().trim().min(1).max(48).optional(),
    lead: z.string().trim().min(1).max(400).optional(),
  })
  .optional()
  .describe(
    'Texts for the tab that holds this module, e.g. { eyebrow: "Gluten-free", title: "Food on the slopes" }.',
  );

/** JSON Schema for the model, without the long date regexes ("format: date" says enough). */
const compact = (s: z.ZodType) => {
  const { $schema: _, ...rest } = z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' }) as Record<
    string,
    unknown
  >;
  return JSON.parse(
    JSON.stringify(rest, (k, v) =>
      k === 'pattern' && typeof v === 'string' && v.length > 60 ? undefined : v,
    ),
  );
};

const RETRY =
  'Fix the listed fields following the examples and call the same tool again. Do not show the errors to the user.';

/** A validation error the model fixes on its own. */
const fixAndRetry = (text: string, structured: Record<string, unknown> = {}) =>
  fail(...withNextStep(text, structured, RETRY));

/** Modules the server assembles itself (traps, sources, the map of confirmed places). */
const SERVER_BUILT = new Set<string>(['checklist', 'sources', 'places']);

/** Modules the model still has to write (checklist and sources are built by the server). */
export function missingModules(trip: Trip, draft: Draft): string[] {
  const saved = new Set((draft.modules ?? []).map((m) => m.type));
  return activeModules(trip.brief).filter((m) => !SERVER_BUILT.has(m) && !saved.has(m));
}

/** Plan-only trips (start_trip output: "plan") end in export_plan instead of the app. */
export const planOnly = (trip: Pick<Trip, 'brief'>) => trip.brief.output === 'plan';

/** The tool that ends the planning: the app preview or, for plan-only trips, the export. */
const finish = (trip: Trip) => (planOnly(trip) ? 'export_plan' : 'preview_app');

/** The next step while writing the plan: days, then each missing module, then the preview. */
function planningStep(trip: Trip, draft: Draft, problems: ValidationProblem[], previewUrl?: string): string {
  if (!draft.days?.length) return `Save the day plan with save_itinerary (trip_id: ${trip.id}).`;
  const missing = missingModules(trip, draft);
  const noTab = planOnly(trip) ? ' No `tab` texts: this trip has no app.' : '';
  if (missing.length)
    return `Save the next module with save_module: ${missing.join(', ')} (each in a separate call).${noTab} Tell the user only briefly what you are working on.`;
  if (problems.length)
    return `Fix the problems listed above (save_itinerary, update_day or save_module), then ${finish(trip)}.`;
  if (planOnly(trip))
    return previewUrl
      ? `Everything is saved and the private app preview is ready: ${previewUrl} (not published). Before you reply to the user, call export_plan (trip_id: ${trip.id}): your summary (days, assumptions, what needs approval) must come from the export, and the reply includes this preview link.`
      : `Everything is saved. Before you reply to the user, call export_plan (trip_id: ${trip.id}) and then preview_app (trip_id: ${trip.id}): the plan is not finished until it is exported, your summary (days, assumptions, what needs approval) must come from the export, and the private app preview goes with it.`;
  return `Everything is saved. Call ${finish(trip)} (trip_id: ${trip.id}).`;
}

/** Saves a draft change only if it does not introduce problems in the part being saved. */
async function saveDraft(
  env: ToolEnv,
  trip: Trip,
  draft: Draft,
  touched: (path: string) => boolean,
  summary: string,
) {
  if (trip.brief.stage !== 'ready' && trip.brief.stage !== 'generated')
    return fail(
      `The brief is not ready (stage: ${trip.brief.stage}). First finish the questions (get_next_questions), then get_planning_context.`,
    );
  const candidate: Trip = { ...trip, draft };
  const checked = await checkTrip(env, candidate);
  const own = checked.problems.filter((p) => touched(p.path));
  if (own.length)
    return fixAndRetry(`Not saved. Fix and send again:\n${formatProblems(own)}`, {
      problems: own,
      saved: false,
    });
  const accepted = trip.brief.accepted_at ? trip.brief : acceptBrief(trip.brief, env.now());
  const brief = accepted.stage === 'generated' ? accepted : { ...accepted, stage: 'generated' as const };
  await env.repo.updateTrip(env.user.id, trip.id, { draft, brief });
  await env.repo.logTripEvent(trip.id, 'generated', env.now());
  // Plan-only trips: once the plan is complete the server builds the private app preview itself,
  // so the data and the app always go out together. Asked to do it, agents skipped it when the
  // user said "don't publish". The preview is not published; a failure here does not fail the save.
  let previewUrl: string | undefined;
  if (planOnly(trip) && checked.doc && !checked.problems.length && !missingModules(trip, draft).length) {
    try {
      const built = await buildPreview(env, trip, draft, TripDocument.parse(checked.doc));
      if (built.ok) previewUrl = built.url;
      else console.error('[preview]', built.text);
    } catch (err) {
      console.error('[preview]', err);
    }
  }
  const rest = checked.problems.length
    ? `\n\nRemaining problems in the trip (fix before publishing):\n${formatProblems(checked.problems)}`
    : '';
  return ok(
    ...withNextStep(
      `${summary}${rest}`,
      {
        saved: true,
        problems: checked.problems,
        missing_modules: missingModules(trip, draft),
        ...(previewUrl ? { preview_url: previewUrl } : {}),
      },
      planningStep(trip, draft, checked.problems, previewUrl),
    ),
    checked.doc ? { doc: checked.doc } : undefined,
  );
}

export function registerPlanningTools(server: McpServer, env: ToolEnv): void {
  server.registerTool(
    'get_planning_context',
    {
      title: 'Planning context',
      description: [
        'Everything needed to write the plan once the brief is ready and the user agreed to generate it:',
        'brief, trip days, bases, confirmed places with clusters and travel times, destination traps,',
        'active app modules with their content schemas, the Day schema and writing rules.',
        'After this: research facts on the web, then save_itinerary and save_module for every active module.',
      ].join(' '),
      inputSchema: z.object({
        trip_id: TripId,
        skip_places: z
          .boolean()
          .default(false)
          .describe('Only when propose_places found none of the places: plan without them.'),
      }),
      annotations: { readOnlyHint: false, openWorldHint: false },
    },
    async ({ trip_id, skip_places }) => {
      return withTrip(env, trip_id, async (trip) => {
        if (trip.brief.stage !== 'ready' && trip.brief.stage !== 'generated')
          return fail(
            `The brief is not ready (stage: ${trip.brief.stage}). First finish the questions (get_next_questions).`,
          );
        // Places from the user's inspirations go on the map before the plan is written: agents
        // that know the destination well tend to skip this and plan from memory.
        if (!skip_places) {
          const [all, inspirations] = await Promise.all([
            env.repo.listPlaces(trip_id),
            env.repo.listInspirations(trip_id),
          ]);
          const mustSee = fieldValue(trip.brief, 'must_see') ?? [];
          if ((inspirations.length || mustSee.length) && !all.length)
            return ok(
              ...withNextStep(
                "The places from the user's inspirations and must-see list are not on the map yet.",
                { trip_id, places_needed: true },
                `Before planning: call propose_places (trip_id: ${trip_id}) with the specific places from the inspirations and the must-see list (bare names; hint = the city or area only), then confirm_places, then get_planning_context again. If propose_places finds none of them, call get_planning_context with skip_places: true.`,
              ),
            );
          if (all.length && all.every((p) => p.status === 'proposed'))
            return ok(
              ...withNextStep(
                `Proposed places are waiting for confirmation: ${all.map((p) => `${p.data.name} [${p.id}]`).join(', ')}.`,
                { trip_id, places_needed: true },
                `Call confirm_places (trip_id: ${trip_id}): confirm the places the user already asked for (inspiration or must-see) without asking again, reject wrong matches, then get_planning_context again.`,
              ),
            );
        }
        const brief = trip.brief.accepted_at ? trip.brief : acceptBrief(trip.brief, env.now());
        if (brief !== trip.brief) await env.repo.updateTrip(env.user.id, trip_id, { brief });

        const meta = defaultMeta(trip)!;
        const days: { date: string; weekday: string; kind: string; base?: string }[] = [];
        const mode = fieldValue(brief, 'travel.mode');
        const bases = fieldValue(brief, 'stays')?.bases ?? [];
        for (let t = Date.parse(meta.dates.start); t <= Date.parse(meta.dates.end); t += 864e5) {
          const date = new Date(t).toISOString().slice(0, 10);
          const first = date === meta.dates.start;
          const last = date === meta.dates.end;
          const base = bases.find((b) => (!b.from || b.from <= date) && (!b.to || date <= b.to));
          days.push({
            date,
            weekday: weekdayShort(date),
            kind: (first || last) && mode && mode !== 'local' ? 'travel' : 'base',
            ...(base ? { base: base.town ? `${base.name}, ${base.town}` : base.name } : {}),
          });
        }

        const places = (await env.repo.listPlaces(trip_id, 'confirmed')).map((p) => p.data);
        const located = bases.filter((b) => b.lat !== undefined && b.lng !== undefined) as {
          name: string;
          lat: number;
          lng: number;
        }[];
        const travel =
          mode === 'car' ? 'car' : fieldValue(brief, 'city.transport') === 'walk' ? 'walk' : 'public';
        const clusters = cluster(places, located).map((c) => ({
          area: c.label,
          center: c.center,
          places: c.members.map((m) => ({
            id: m.id,
            name: m.name,
            category: m.category,
            opening_hours: m.opening_hours,
            minutes_from_center: travelMinutes(c.center, m, travel),
          })),
          ...(located[0] ? { minutes_from_base: travelMinutes(located[0], c.center, travel) } : {}),
        }));

        const traps = evaluateTraps(brief);
        const modules = activeModules(brief).map((id) => {
          const def = MODULES[id] as ModuleDefinition;
          return { type: id, guidance: def.guidance, schema: compact(def.contentSchema) };
        });
        const variants = fieldValue(brief, 'style.variants') ?? 3;
        const plan = planOnly(trip);
        const rules = [
          'Write in English, briefly and to the point, like a guide from a friend.',
          variants === 3
            ? 'Every day at the destination has 3 variants A/B/C (e.g. good / bad weather, full day / easier, another place). The choice is left for the morning.'
            : 'One variant per day (A).',
          'Travel days (kind: "travel") have variants too, shorter ones. Fixed points (a flight, timed tickets) go in `fixed`.',
          'Item text: RichText – only **bold** and [link](https://…). No HTML and no emoji.',
          'Check opening hours, prices, rules and timetables on the web and add the source to sources[] (id, title, url) and source_ids in the item.',
          'Refer to confirmed places by place_id; the app adds "Directions" and a link to the video.',
          'Chips: run colours (blue/red/black), info (distance, loop name), ok.',
          'Destination traps are already on the list (checklist module) – do not repeat them, only add your own items.',
          'Prices (offers, tickets): the text for people in `price` (or `estimate`), and the same price as numbers in `amount`, `currency` (ISO 4217) and `unit` (person, night, trip, item) for agents. Leave the numbers out when there is no single figure.',
          ...(plan
            ? [
                'This trip is plan only (no app): skip theme, meta and tab texts; the result is read with export_plan.',
              ]
            : []),
        ];

        const text = [
          briefText(brief, traps),
          '',
          `Days (${days.length}): ${days.map((d) => `${d.weekday} ${d.date}${d.kind === 'travel' ? ' (travel there/back)' : ''}${d.base ? ` – base: ${d.base}` : ''}`).join('; ')}`,
          places.length
            ? `Confirmed places (${places.length}) in clusters: ${clusters.map((c) => `${c.area}: ${c.places.map((p) => `${p.name} [${p.id}]`).join(', ')}`).join(' | ')}`
            : 'No confirmed places from inspirations.',
          `Active modules: ${modules.map((m) => m.type).join(', ')}.`,
          plan
            ? 'Output: plan only (no app) – the plan ends in export_plan.'
            : `Suggested theme: ${JSON.stringify(suggestTheme(brief))}. Suggested meta: ${JSON.stringify({ title: meta.title, subtitle: meta.subtitle })}.`,
          '',
          'Rules:',
          ...rules.map((r) => `- ${r}`),
          '',
          plan
            ? 'Next: save_itinerary (days + sources), then save_module for each active module (except the checklist with traps, which is built automatically – you may add to it), then export_plan and preview_app.'
            : 'Next: save_itinerary (days + sources + meta + theme), then save_module for each active module (except the checklist with traps, which is built automatically – you may add to it), then preview_app.',
          '',
          `Day schema (Day): ${JSON.stringify(compact(Day))}`,
          `Module schemas: ${JSON.stringify(Object.fromEntries(modules.map((m) => [m.type, m.schema])))}`,
        ].join('\n');

        const toWrite = modules.map((m) => m.type).filter((m) => !SERVER_BUILT.has(m));
        return ok(
          ...withNextStep(
            text,
            {
              trip_id,
              meta,
              ...(plan ? { output: 'plan' } : { theme: suggestTheme(brief) }),
              days,
              clusters,
              traps: trapChecklist(traps).items,
              // Hosts may hand the model only structuredContent, so the schemas must be here too.
              modules,
              day_schema: compact(Day),
              rules,
            },
            `Tell the user in one sentence that you are preparing the plan. Check facts (opening hours, prices, rules) on the web with sources, then save_itinerary with all ${days.length} days${plan ? ' (no theme or meta)' : ''}, then save_module for: ${toWrite.join(', ')}${plan ? ' (no tab texts)' : ''}, then ${plan ? 'export_plan and preview_app' : 'preview_app'}. Do not show JSON to the user.`,
          ),
        );
      });
    },
  );

  server.registerTool(
    'save_itinerary',
    {
      title: 'Save the day plan',
      description:
        'Saves the day-by-day plan (replaces all days), plus optional meta, theme and sources. Days follow the Day schema from get_planning_context: variants A/B/C, items with RichText, place_id for confirmed places, source_ids for facts. If validation fails nothing is saved: the error names each field, says what is wrong and gives a valid example. Fix and call again.',
      inputSchema: z.object({
        trip_id: TripId,
        days: z
          .array(z.unknown())
          .min(1)
          .max(60)
          .describe('Day[] – see the Day schema in get_planning_context.'),
        meta: MetaPatch,
        theme: z.unknown().optional().describe('{ scene, palette, params } – palette is a named preset.'),
        sources: z
          .array(z.unknown())
          .max(80)
          .optional()
          .describe('Source[] {id, title, url (https)} – merged by id.'),
      }),
      annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ trip_id, days, meta, theme, sources }) => {
      return withTrip(env, trip_id, async (trip) => {
        const parsedDays = z.array(Day).safeParse(days);
        const parsedTheme = theme === undefined ? null : Theme.safeParse(theme);
        const parsedSources = sources === undefined ? null : z.array(Source).safeParse(sources);
        const problems = [
          ...(parsedDays.success
            ? []
            : describeIssues(z.array(Day), parsedDays.error, days).map((p) => ({
                ...p,
                path: `days${p.path.startsWith('[') ? '' : '.'}${p.path}`,
              }))),
          ...(parsedTheme && !parsedTheme.success
            ? describeIssues(Theme, parsedTheme.error, theme).map((p) => ({ ...p, path: `theme.${p.path}` }))
            : []),
          ...(parsedSources && !parsedSources.success
            ? describeIssues(z.array(Source), parsedSources.error, sources).map((p) => ({
                ...p,
                path: `sources${p.path}`,
              }))
            : []),
        ];
        if (problems.length)
          return fixAndRetry(`Not saved. Fix and send again:\n${formatProblems(problems)}`, {
            problems,
          });

        const merged = new Map((trip.draft.sources ?? []).map((s) => [s.id, s]));
        for (const s of parsedSources?.data ?? []) merged.set(s.id, s);
        const draft: Draft = {
          ...trip.draft,
          days: parsedDays.data!,
          ...(meta ? { meta: { ...trip.draft.meta, ...meta } } : {}),
          ...(parsedTheme?.data ? { theme: parsedTheme.data } : {}),
          sources: [...merged.values()],
        };
        const variants = parsedDays.data!.reduce((n, d) => n + d.variants.length, 0);
        return saveDraft(
          env,
          trip,
          draft,
          (p) =>
            p.startsWith('days') || p.startsWith('meta') || p.startsWith('theme') || p.startsWith('sources'),
          `Plan saved: ${parsedDays.data!.length} days, ${variants} variants. Next: save_module for the active modules, then ${finish(trip)}.`,
        );
      });
    },
  );

  server.registerTool(
    'update_day',
    {
      title: 'Update one day',
      description:
        'Replaces one day of the plan (matched by date). Use it for changes the user asks for after the plan exists. Same Day schema and validation as save_itinerary.',
      inputSchema: z.object({
        trip_id: TripId,
        date: z.iso.date(),
        day: z.unknown().describe('Day – see get_planning_context.'),
        sources: z.array(z.unknown()).max(20).optional(),
      }),
      annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ trip_id, date, day, sources }) => {
      return withTrip(env, trip_id, async (trip) => {
        const parsed = Day.safeParse(day);
        if (!parsed.success) {
          const problems = describeIssues(Day, parsed.error, day).map((p) => ({
            ...p,
            path: `day.${p.path}`,
          }));
          return fixAndRetry(`Not saved. Fix and send again:\n${formatProblems(problems)}`, {
            problems,
          });
        }
        if (parsed.data.date !== date)
          return fixAndRetry(`day.date (${parsed.data.date}) must equal date (${date}).`);
        const parsedSources = sources ? z.array(Source).safeParse(sources) : null;
        if (parsedSources && !parsedSources.success)
          return fixAndRetry(formatProblems(describeIssues(z.array(Source), parsedSources.error, sources)));
        const others = (trip.draft.days ?? []).filter((d) => d.date !== date);
        const merged = new Map((trip.draft.sources ?? []).map((s) => [s.id, s]));
        for (const s of parsedSources?.data ?? []) merged.set(s.id, s);
        const draft: Draft = {
          ...trip.draft,
          days: [...others, parsed.data].sort((a, b) => a.date.localeCompare(b.date)),
          sources: [...merged.values()],
        };
        return saveDraft(
          env,
          trip,
          draft,
          (p) => p.startsWith('days') || p.startsWith('sources'),
          `Day ${date} saved.`,
        );
      });
    },
  );

  server.registerTool(
    'save_module',
    {
      title: 'Save an app module',
      description:
        'Saves the content of one app module (tab section), e.g. food, phrases, info_cards, route, tickets, checklist. `module` follows the module schema from get_planning_context and has an `id` (unique, e.g. "food") and `type`. Saving with an existing id replaces it. Trap items are added to the checklist automatically. Prices in offers and tickets: the text in `price` (or `estimate`) for people and, when there is one figure, the same price as numbers in `amount` + `currency` (ISO 4217) + `unit` for agents – fill both. Optional `tab` sets the texts of the tab that shows this module (trip app only; leave it out for plan-only trips).',
      inputSchema: z.object({
        trip_id: TripId,
        module: z.unknown().describe('Module content with id and type.'),
        tab: TabOverride,
        sources: z
          .array(z.unknown())
          .max(40)
          .optional()
          .describe('Sources referenced by this module (merged by id).'),
      }),
      annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ trip_id, module, tab, sources }) => {
      return withTrip(env, trip_id, async (trip) => {
        const parsed = Module.safeParse(module);
        if (!parsed.success) {
          const problems = describeIssues(Module, parsed.error, module).map((p) => ({
            ...p,
            path: `module.${p.path}`,
          }));
          return fixAndRetry(`Not saved. Fix and send again:\n${formatProblems(problems)}`, {
            problems,
          });
        }
        const parsedSources = sources ? z.array(Source).safeParse(sources) : null;
        if (parsedSources && !parsedSources.success)
          return fixAndRetry(formatProblems(describeIssues(z.array(Source), parsedSources.error, sources)));
        const mod = parsed.data;
        const list = [...(trip.draft.modules ?? [])];
        const at = list.findIndex((m) => m.id === mod.id);
        if (at >= 0) list[at] = mod;
        else list.push(mod);
        const merged = new Map((trip.draft.sources ?? []).map((s) => [s.id, s]));
        for (const s of parsedSources?.data ?? []) merged.set(s.id, s);
        const draft: Draft = {
          ...trip.draft,
          modules: list,
          sources: [...merged.values()],
          ...(tab ? { tab_overrides: { ...trip.draft.tab_overrides, [mod.id]: tab } } : {}),
        };
        const missing = activeModules(trip.brief).filter(
          (t) => t !== 'sources' && t !== 'places' && t !== 'checklist' && !list.some((m) => m.type === t),
        );
        return saveDraft(
          env,
          trip,
          draft,
          (p) => p.startsWith('modules') || p.startsWith('tabs') || p.startsWith('sources'),
          `Module ${mod.type} (${mod.id}) saved.${missing.length ? ` Still missing: ${missing.join(', ')}.` : ` All active modules have content – time for ${finish(trip)}${planOnly(trip) ? ', before you reply to the user' : ''}.`}`,
        );
      });
    },
  );
}
