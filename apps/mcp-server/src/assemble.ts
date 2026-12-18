import { formatDateRange, hasKey, t } from '@trip-planner/i18n';
import { evaluateTraps, type Trap } from '@trip-planner/onboarding';
import {
  activeModules,
  type Brief,
  COUNTRIES,
  defaultTabLayout,
  fieldValue,
  HttpsUrl,
  MAX_TABS,
  type Module,
  type ModuleOf,
  type PaletteId,
  type Place,
  type SceneId,
  type Source,
  type Tab,
  type Theme,
  type TripDocumentInput,
} from '@trip-planner/schema';
import type { Inspiration, StoredPlace, Trip } from './store/types.ts';

/** Turns the saved pieces of a trip into a TripDocument candidate (validated by the caller). */

export function suggestTheme(brief: Pick<Brief, 'fields'>): Theme {
  const types = fieldValue(brief, 'trip_types') ?? [];
  const pick = (scene: SceneId, palette: PaletteId): Theme => ({ scene, palette, params: {} });
  if (types.includes('ski'))
    return { scene: 'mountains', palette: 'rose', params: { gondola: true, snow: true } };
  if (types.includes('nature'))
    return { scene: 'mountains', palette: 'forest', params: { gondola: false, snow: false } };
  if (types.includes('beach')) return pick('sea', 'ocean');
  if (types.includes('road')) return pick('countryside', 'sunset');
  return {
    scene: 'city',
    palette: types.includes('food') ? 'sunset' : 'slate',
    params: { skyline: 'old_town' },
  };
}

export function defaultMeta(trip: Trip): TripDocumentInput['meta'] | null {
  const b = trip.brief;
  const dates = fieldValue(b, 'dates');
  if (!dates?.start || !dates.end) return null;
  const dest = fieldValue(b, 'destination');
  const party = fieldValue(b, 'party');
  const people = party ? party.adults + party.children.length : 0;
  const year = dates.start.slice(0, 4);
  const partyLabel = people ? `${people} ${people === 1 ? 'person' : 'people'}` : null;
  const country = dest?.countries?.[0];
  const sub = [formatDateRange(dates.start, dates.end, false), partyLabel].filter(Boolean).join(' · ');
  return {
    title: `${(dest?.name ?? trip.title).slice(0, 26)} ${year}`.trim(),
    subtitle: sub,
    dates: { start: dates.start, end: dates.end },
    locale: 'en',
    ...(country && COUNTRIES[country] ? { timezone: COUNTRIES[country].tz } : {}),
    ...(fieldValue(b, 'travel.origin') ? { origin: fieldValue(b, 'travel.origin') } : {}),
    ...(partyLabel ? { party_label: partyLabel } : {}),
  };
}

export function toPlace(p: StoredPlace, inspirations: Inspiration[]): Place {
  const insp = inspirations.find((i) => i.id === p.data.inspiration_id);
  return {
    id: p.data.id,
    name: p.data.name,
    lat: p.data.lat,
    lng: p.data.lng,
    category: p.data.category,
    ...(p.data.address ? { address: p.data.address } : {}),
    ...(p.data.opening_hours ? { opening_hours: p.data.opening_hours } : {}),
    provider_ids: p.data.provider_ids ?? {},
    inspirations:
      // Links that would not validate (old data, http dev origin) are dropped, not fatal.
      insp?.url && insp.platform !== 'manual' && HttpsUrl.safeParse(insp.url).success
        ? [
            {
              url: insp.url,
              platform: insp.platform,
              ...(insp.author ? { author: insp.author } : {}),
              ...(insp.thumbnail_url && HttpsUrl.safeParse(insp.thumbnail_url).success
                ? { thumbnail_url: insp.thumbnail_url }
                : {}),
            },
          ]
        : [],
  };
}

const sourceId = (rule: string, i: number) => `rule-${rule}${i ? `-${i + 1}` : ''}`;

/** Trap rules always end up on the checklist, with their curated sources. */
export function trapChecklist(traps: Trap[]): { items: ModuleOf<'checklist'>['items']; sources: Source[] } {
  return {
    items: traps.map((tr) => ({
      id: tr.rule_id,
      title: tr.title,
      ...(tr.note ? { note: tr.note } : {}),
      rule_id: tr.rule_id,
      ...(tr.sources.length ? { source_ids: tr.sources.map((_, i) => sourceId(tr.rule_id, i)) } : {}),
    })),
    sources: traps.flatMap((tr) =>
      tr.sources.map((s, i) => ({ id: sourceId(tr.rule_id, i), title: s.title, url: s.url })),
    ),
  };
}

function mergeChecklist(
  mod: ModuleOf<'checklist'> | undefined,
  traps: Trap[],
  sourceIdFor: (id: string) => string,
): ModuleOf<'checklist'> | undefined {
  const items = trapChecklist(traps).items.map((i) => ({
    ...i,
    ...(i.source_ids ? { source_ids: i.source_ids.map(sourceIdFor) } : {}),
  }));
  if (!mod && !items.length) return undefined;
  const base = mod ?? { id: 'lista', type: 'checklist' as const, items: [] };
  // The model may have copied trap items (with rule-* source ids) into its own list.
  const own = base.items.map((i) => (i.source_ids ? { ...i, source_ids: i.source_ids.map(sourceIdFor) } : i));
  const have = new Set(own.map((i) => i.rule_id ?? i.id));
  return { ...base, items: [...items.filter((i) => !have.has(i.rule_id!)), ...own] };
}

/** At most MAX_TABS tabs: the least important ones fold into the last tab (Info). */
function fitTabs(tabs: Tab[]): Tab[] {
  const out = [...tabs];
  while (out.length > MAX_TABS) {
    const [extra] = out.splice(out.length - 2, 1);
    const last = out[out.length - 1]!;
    out[out.length - 1] = { ...last, modules: [...extra!.modules, ...last.modules] };
  }
  return out;
}

export function assemble(
  trip: Trip,
  places: StoredPlace[],
  inspirations: Inspiration[],
): TripDocumentInput | null {
  const meta = defaultMeta(trip);
  if (!meta) return null;
  const d = trip.draft;
  const traps = evaluateTraps(trip.brief);

  // Curated trap sources join the model's sources; the same URL is never listed twice.
  const sources: Source[] = [...(d.sources ?? [])];
  const remap = new Map<string, string>();
  for (const s of trapChecklist(traps).sources) {
    const existing = sources.find((x) => x.url === s.url);
    if (existing) remap.set(s.id, existing.id);
    else if (!sources.some((x) => x.id === s.id)) sources.push(s);
  }

  let modules: Module[] = [...(d.modules ?? [])];
  const checklistIdx = modules.findIndex((m) => m.type === 'checklist');
  const checklist = mergeChecklist(
    checklistIdx >= 0 ? (modules[checklistIdx] as ModuleOf<'checklist'>) : undefined,
    traps,
    (id) => remap.get(id) ?? id,
  );
  if (checklist)
    modules =
      checklistIdx >= 0
        ? modules.map((m, i) => (i === checklistIdx ? checklist : m))
        : [checklist, ...modules];
  if (sources.length && !modules.some((m) => m.type === 'sources'))
    modules.push({ id: 'zrodla', type: 'sources' });
  const confirmed = places.filter((p) => p.status === 'confirmed');
  if (
    confirmed.length &&
    !modules.some((m) => m.type === 'places') &&
    activeModules(trip.brief).includes('places')
  )
    modules.push({ id: 'mapa', type: 'places' });

  const tabs: Tab[] = defaultTabLayout(modules).map(({ slot, moduleIds }) => {
    const override = moduleIds.map((id) => d.tab_overrides?.[id]).find(Boolean) ?? {};
    const tr = (k: string) => (hasKey(k) ? t(k) : k);
    return {
      id: slot.id,
      icon: slot.icon,
      label: override.label ?? tr(slot.label),
      eyebrow: override.eyebrow ?? tr(slot.eyebrow),
      title: override.title ?? tr(slot.title),
      ...(override.lead ? { lead: override.lead } : {}),
      modules: moduleIds,
    };
  });

  return {
    version: 1,
    meta: { ...meta, ...(d.meta ?? {}), dates: meta.dates, locale: 'en' },
    theme: d.theme ?? suggestTheme(trip.brief),
    places: confirmed.map((p) => toPlace(p, inspirations)),
    days: d.days ?? [],
    modules,
    tabs: fitTabs(tabs),
    sources,
  };
}
