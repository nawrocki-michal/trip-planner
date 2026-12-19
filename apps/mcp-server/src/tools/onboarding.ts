import type { McpServer } from '@modelcontextprotocol/server';
import { formatDateRange, type MessageKey, t } from '@trip-planner/i18n';
import {
  type Answer,
  applyAnswers,
  briefText,
  completeness,
  createBrief,
  data,
  evaluateTraps,
  formatValue,
  type NextQuestions,
  nextQuestions,
  questionsText,
  recordAsked,
  requiredFields,
} from '@trip-planner/onboarding';
import {
  activeModules,
  type Brief,
  COUNTRIES,
  defaultTabLayout,
  FIELD_IDS,
  type FieldId,
  fieldValue,
  formatProblems,
  STAGES,
} from '@trip-planner/schema';
import { z } from 'zod';
import { ui } from '../widgets.ts';
import {
  fail,
  fieldFormat,
  isResult,
  loadTrip,
  ok,
  type ToolEnv,
  TripId,
  withNextStep,
  withTrip,
} from './common.ts';

const AnswerSchema = z.object({
  field: z.enum(FIELD_IDS as [FieldId, ...FieldId[]]).describe('Brief field id, e.g. "dates" or "ski.level"'),
  value: z.unknown().optional().describe('Value in the format given next to the question (JSON).'),
  status: z
    .enum(['confirmed', 'inferred'])
    .optional()
    .describe(
      '"confirmed" when the user said it (default); "inferred" when you deduced it and the user should confirm.',
    ),
  dont_know: z
    .boolean()
    .optional()
    .describe('The user does not know or asked you to propose: the server assumes a default.'),
});

/** Rounds are recorded so that a question skipped twice falls back to its default. */
async function nextRound(
  env: ToolEnv,
  tripId: string,
  brief: Brief,
): Promise<{ brief: Brief; next: NextQuestions }> {
  // A trip can jump stages in one answer; record every stage it passed (each kind once).
  const passed = STAGES.slice(0, STAGES.indexOf(brief.stage) + 1).filter((st) => st !== 'draft');
  for (const stage of passed) await env.repo.logTripEvent(tripId, stage, env.now());
  let next = nextQuestions(brief);
  let updated = recordAsked(
    brief,
    next.questions.map((q) => q.id),
    env.now(),
  );
  // Asking a third time filled a default: ask what is still open instead of repeating it.
  if (JSON.stringify(updated.fields) !== JSON.stringify(brief.fields)) {
    next = nextQuestions(updated);
    updated = { ...updated, asked: [...brief.asked, ...next.questions.map((q) => q.id)] };
  }
  await env.repo.updateTrip(env.user.id, tripId, { brief: updated });
  return { brief: updated, next };
}

export function questionsPayload(next: NextQuestions) {
  return {
    stage: next.stage,
    completeness: next.completeness,
    instruction: next.instruction,
    questions: next.questions.map((q) => ({
      ...q,
      formats: Object.fromEntries(q.fields.map((f) => [f, fieldFormat(f)])),
    })),
  };
}

function questionsWithFormats(next: NextQuestions): string {
  const base = questionsText(next);
  if (!next.questions.length) return base;
  const formats = [...new Set(next.questions.flatMap((q) => q.fields))].map(
    (f) => `- ${f}: ${fieldFormat(f)}`,
  );
  return `${base}\n\nValue formats for update_brief (JSON Schema):\n${formats.join('\n')}`;
}

/** Brief rows ready to display (widget brief_card). */
function briefLines(b: Brief) {
  const d = data();
  const req = new Set(requiredFields(b));
  return (Object.keys(d.fieldLabels) as FieldId[])
    .filter((id) => req.has(id) || b.fields[id])
    .map((id) => {
      const f = b.fields[id];
      const known = f && f.status !== 'unknown';
      return {
        field: id,
        label: d.fieldLabels[id]!.en,
        value: known ? formatValue(id, f.value) : '—',
        status: f?.status ?? 'unknown',
        required: req.has(id),
        ...(f?.needs_confirmation ? { needs_confirmation: true } : {}),
      };
    });
}

/** First value after the core (onboarding §4): the shape of the trip before more questions. */
export function outline(brief: Brief): string | null {
  const dates = fieldValue(brief, 'dates');
  const mode = fieldValue(brief, 'travel.mode');
  if (!dates?.start || !dates.end) return null;
  const days = Math.round((Date.parse(dates.end) - Date.parse(dates.start)) / 864e5) + 1;
  const travel = mode && mode !== 'local' ? 2 : 0;
  const parts = travel
    ? `1 travel day, ${days - travel} at the destination, 1 day back`
    : `${days} at the destination`;
  return `Trip outline: ${days} days – ${parts}.`;
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').trim();

/**
 * A destination typed into the form is just a name: find its country (traps, language,
 * currency) and position. Known country names first, then the geocoder; a failure keeps the
 * name as it is – never an error for the user.
 */
async function resolveDestination(env: ToolEnv, brief: Brief): Promise<Brief> {
  const f = brief.fields.destination;
  const v = f?.value as { name: string; countries?: string[]; lat?: number } | undefined;
  if (!f || !v || v.countries?.length) return brief;
  const code = Object.entries(COUNTRIES).find(([, c]) => norm(c.name) === norm(v.name))?.[0];
  let found: { countries?: string[]; lat?: number; lng?: number } = code ? { countries: [code] } : {};
  if (!code) {
    try {
      const [r] = await env.geocoder.search({ name: v.name });
      if (r) found = { ...(r.country ? { countries: [r.country] } : {}), lat: r.lat, lng: r.lng };
    } catch {
      return brief;
    }
  }
  if (!found.countries && found.lat === undefined) return brief;
  return { ...brief, fields: { ...brief.fields, destination: { ...f, value: { ...v, ...found } } } };
}

/** Resolves the destination and lets derived fields and the stage follow the new country. */
async function withDestination(env: ToolEnv, brief: Brief): Promise<Brief> {
  const resolved = await resolveDestination(env, brief);
  return resolved === brief ? brief : applyAnswers(resolved, [], { now: env.now(), source: 'user' }).brief;
}

/** Dates the server has just proposed from a month (onboarding: assumed, user may correct). */
function proposedDates(before: Brief | undefined, after: Brief) {
  const d = after.fields.dates;
  if (d?.source !== 'default') return undefined;
  if (JSON.stringify(before?.fields.dates?.value) === JSON.stringify(d.value)) return undefined;
  return d.value as { start: string; end: string };
}

function datesNote(dates: { start: string; end: string }): string {
  return `Exact dates are not known – I assumed ${formatDateRange(dates.start, dates.end)} (an assumption, can be changed at any time).`;
}

/** One next step for the model during the interview. */
function interviewStep(
  tripId: string,
  brief: Brief,
  next: NextQuestions,
  opts: { dates?: boolean; problems?: boolean },
): string {
  if (opts.problems)
    return `Some fields were not saved: fix them following the examples above and call update_brief (trip_id: ${tripId}) – without asking the user. Then do the step update_brief returns.`;
  if (!next.questions.length)
    return brief.stage === 'ready' || brief.stage === 'generated'
      ? `The brief is ready. Ask in one sentence whether to prepare the plan (the form also has a "Generate plan" button). When the user agrees, call get_planning_context (trip_id: ${tripId}).`
      : `Call get_next_questions (trip_id: ${tripId}).`;
  const dates = opts.dates ? ' Mention the dates I assumed (they can be changed).' : '';
  return [
    `If your app shows the Trip Planner form with this result (MCP Apps widgets, e.g. claude.ai): the user answers there and the next rounds appear in it on their own – write just one short sentence, e.g. "Fill in the form – Trip Planner will guide you from there."${dates} Do not ask the questions in text and do not call more tools.`,
    `If your app cannot show widgets (e.g. Claude Code, MCP Inspector): ask exactly the questions listed above in one message, with their options${dates ? ', and mention the dates I assumed' : ''}, then save the answers with update_brief (trip_id: ${tripId}); "not sure" = dont_know.`,
    `Either way, answers the user gives in chat are saved with update_brief (trip_id: ${tripId}).`,
  ].join(' ');
}

export function registerOnboardingTools(server: McpServer, env: ToolEnv): void {
  server.registerTool(
    'start_trip',
    {
      _meta: ui('questions'),
      title: 'Start planning a trip',
      description: [
        'Start planning a new trip. Call this first when the user writes "Plan with Trip Planner" (or mentions Trip Planner or wants to plan a trip), with their message as `description` – do not ask anything before it.',
        'The user then answers in the Trip Planner form shown with the result; do not ask the questions in chat.',
        'Put everything the user already said into `known` (destination with ISO country codes, dates, party, trip types…);',
        'use status "inferred" for things you deduced rather than heard. The server decides what to ask next: ask exactly',
        'the returned questions, in one message, and do not add your own questions.',
      ].join(' '),
      inputSchema: z.object({
        description: z.string().min(1).max(4000).describe("The user's own words about the trip."),
        known: z.array(AnswerSchema).max(30).default([]).describe('Fields the user already gave you.'),
        output: z
          .enum(['app', 'plan'])
          .default('app')
          .describe(
            '"app" (default): the plan ends in a trip app to share. "plan": only the plan as data (export_plan), no app – e.g. when you are an agent in a team chat or another agent acts on the plan.',
          ),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ description, known, output }) => {
      const id = env.newId();
      await env.repo.ensureUser(env.user.id, env.user.email);
      const r = applyAnswers(
        createBrief({ id, tripId: id, description, now: env.now() }),
        known as Answer[],
        {
          now: env.now(),
          source: 'user',
        },
      );
      r.brief = await withDestination(env, r.brief);
      if (output === 'plan') r.brief = { ...r.brief, output: 'plan' };
      const title = fieldValue(r.brief, 'destination')?.name ?? '';
      await env.repo.createTrip({ id, user_id: env.user.id, title, brief: r.brief });
      await env.repo.logTripEvent(id, 'started', env.now());
      const { brief, next } = await nextRound(env, id, r.brief);
      const problems = r.problems.length
        ? `\n\nSome fields were not saved:\n${formatProblems(r.problems)}`
        : '';
      const dates = proposedDates(undefined, brief);
      const text = [
        `Trip created (trip_id: ${id}).${problems}`,
        dates ? datesNote(dates) : null,
        questionsWithFormats(next),
      ];
      return ok(
        ...withNextStep(
          text.filter(Boolean).join('\n\n'),
          {
            trip_id: id,
            ...questionsPayload(next),
            outline: outline(brief),
            problems: r.problems,
            ...(dates ? { assumed_dates: dates } : {}),
            output,
          },
          interviewStep(id, brief, next, { dates: !!dates, problems: r.problems.length > 0 }),
        ),
      );
    },
  );

  server.registerTool(
    'get_next_questions',
    {
      _meta: ui('questions'),
      title: 'Next questions',
      description:
        'Returns the next onboarding questions for a trip (max 4, one topic), the stage and completeness. Ask exactly these questions in one message and do not add your own. When there are none and the stage is "ready", show the brief (show_brief).',
      inputSchema: z.object({ trip_id: TripId }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ trip_id }) => {
      return withTrip(env, trip_id, async (trip) => {
        const { brief, next } = await nextRound(env, trip_id, trip.brief);
        return ok(
          ...withNextStep(
            questionsWithFormats(next),
            { trip_id, ...questionsPayload(next), outline: outline(brief) },
            interviewStep(trip_id, brief, next, {}),
          ),
        );
      });
    },
  );

  server.registerTool(
    'update_brief',
    {
      _meta: ui('questions'),
      title: 'Save answers',
      description:
        "Saves the user's answers to the trip brief and returns the next questions. One entry per field. Use dont_know when the user does not know or wants you to propose. Validation errors name the field and show a valid example: fix and call again with just those fields.",
      inputSchema: z.object({ trip_id: TripId, answers: z.array(AnswerSchema).min(1).max(30) }),
      annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ trip_id, answers }) => {
      return withTrip(env, trip_id, async (trip) => {
        const r = applyAnswers(trip.brief, answers as Answer[], { now: env.now(), source: 'user' });
        r.brief = await withDestination(env, r.brief);
        const title = trip.title || fieldValue(r.brief, 'destination')?.name || '';
        await env.repo.updateTrip(env.user.id, trip_id, { brief: r.brief, title });
        const { brief, next } = await nextRound(env, trip_id, r.brief);
        const saved = answers.length - r.problems.length;
        const proposed = proposedDates(trip.brief, brief);
        const parts = [
          saved > 0 ? `Answers saved (${saved}).` : null,
          proposed ? datesNote(proposed) : null,
          r.problems.length
            ? `Errors – fix and send again only these fields:\n${formatProblems(r.problems)}`
            : null,
          r.skipped.length ? `No default value, ask again later: ${r.skipped.join(', ')}.` : null,
          r.skipped.includes('dates')
            ? 'Without dates the days of the plan cannot be laid out. A month and trip length are enough (dates.month, dates.length_days) – I will propose exact dates myself.'
            : null,
          questionsWithFormats(next),
        ];
        const payload = {
          trip_id,
          ...questionsPayload(next),
          outline: outline(brief),
          problems: r.problems,
          skipped: r.skipped,
          ...(proposed ? { assumed_dates: proposed } : {}),
        };
        if (r.problems.length === answers.length)
          return fail(
            ...withNextStep(
              parts.filter(Boolean).join('\n\n'),
              payload,
              'Fix the fields with errors following the examples and call update_brief again – do not ask the user again.',
            ),
          );
        return ok(
          ...withNextStep(
            parts.filter(Boolean).join('\n\n'),
            payload,
            interviewStep(trip_id, brief, next, { dates: !!proposed }),
          ),
        );
      });
    },
  );

  server.registerTool(
    'show_brief',
    {
      _meta: ui('brief_card'),
      title: 'Show brief',
      description:
        'Shows the trip brief: every field with its value and status (confirmed / inferred / assumed / unknown), completeness, active app modules and destination traps that will go on the checklist. Use it when the brief is ready, before generating the plan, or when the user asks what you know.',
      inputSchema: z.object({ trip_id: TripId }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ trip_id }) => {
      const trip = await loadTrip(env, trip_id);
      if (isResult(trip)) return trip;
      const b = trip.brief;
      const traps = evaluateTraps(b);
      const modules = activeModules(b);
      const text = `${briefText(b, traps)}\n\nApp modules: ${modules.join(', ')}.`;
      if (!Object.keys(b.fields).length) return fail('The brief is empty. Start with get_next_questions.');
      const step =
        b.stage === 'ready' || b.stage === 'generated'
          ? `Briefly show what I know (especially the assumptions) and ask whether to generate the plan. When the user agrees, call get_planning_context (trip_id: ${trip_id}). If they want to change something – update_brief.`
          : `The brief is not ready. Call get_next_questions (trip_id: ${trip_id}) and ask the returned questions.`;
      return ok(
        ...withNextStep(
          text,
          {
            trip_id,
            stage: b.stage,
            completeness: completeness(b),
            required: requiredFields(b),
            fields: b.fields,
            lines: briefLines(b),
            tabs: [
              t('tab.plan'),
              ...defaultTabLayout(modules.map((m) => ({ id: m, type: m }))).map(({ slot }) =>
                t(slot.label as MessageKey),
              ),
            ],
            modules,
            traps,
          },
          step,
        ),
      );
    },
  );
}
