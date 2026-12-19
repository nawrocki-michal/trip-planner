import { z } from 'zod';
import { Elevation, HttpsUrl, Id, ISODate, Item, ShortText, Source } from './common.ts';
import { Module } from './modules.ts';
import { RichText } from './richtext.ts';
import { Theme } from './theme.ts';

export const PLACE_CATEGORIES = [
  'food',
  'cafe',
  'bar',
  'viewpoint',
  'museum',
  'sight',
  'nature',
  'beach',
  'ski',
  'shop',
  'stay',
  'transport',
  'activity',
  'other',
] as const;

export const Inspiration = z.object({
  url: HttpsUrl,
  platform: z.enum(['tiktok', 'instagram', 'youtube', 'web', 'manual']),
  author: z.string().trim().max(80).optional(),
  thumbnail_url: HttpsUrl.optional(),
});

export const Place = z.object({
  id: Id,
  name: ShortText(80, 'Miradouro da Senhora do Monte'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  category: z.enum(PLACE_CATEGORIES),
  address: z.string().trim().max(160).optional(),
  opening_hours: z.string().trim().max(160).optional(),
  note: RichText.optional(),
  provider_ids: z.record(z.string(), z.string().max(200)).default({}),
  inspirations: z.array(Inspiration).max(10).default([]),
});

export const VariantKey = z.enum(['A', 'B', 'C']);

export const Variant = z.object({
  key: VariantKey,
  name: ShortText(24, 'Sellaronda'),
  sub: ShortText(24, 'all day'),
  lead: RichText,
  /** Overrides the day profile; null hides it for this variant. */
  elevation: Elevation.nullable().optional(),
  items: z.array(Item).min(1).max(14),
});

export const Day = z.object({
  date: ISODate,
  /** travel days are skipped when picking the default day before the trip. */
  kind: z.enum(['travel', 'base', 'move']).default('base'),
  area: ShortText(48, 'Kronplatz · Reischach i Ried'),
  title: ShortText(48, 'Long runs'),
  lead: RichText,
  warn: RichText.optional(),
  elevation: Elevation.optional(),
  /** Fixed points shared by every variant (flight, concert, booked table). */
  fixed: z
    .object({ title: ShortText(48, 'Fixed points').optional(), items: z.array(Item).min(1).max(8) })
    .optional(),
  variants: z.array(Variant).min(1).max(3),
  after: z
    .object({ title: ShortText(48, 'Back (every variant)'), items: z.array(Item).min(1).max(10) })
    .optional(),
});

export const TAB_ICONS = ['list', 'utensils', 'info', 'ticket', 'route', 'map', 'chat', 'star'] as const;

export const Tab = z.object({
  id: Id,
  label: ShortText(12, 'Food'),
  icon: z.enum(TAB_ICONS),
  eyebrow: ShortText(32, 'Gluten-free'),
  title: ShortText(48, 'Food on the slopes'),
  lead: RichText.optional(),
  /** Module instance ids, rendered top to bottom. */
  modules: z.array(Id).min(1).max(8),
});

export const MAX_TABS = 4; // plus the built-in Plan tab = 5 slots in the bottom bar

export const TripMeta = z.object({
  title: ShortText(32, 'Kronplatz 2027'),
  subtitle: ShortText(80, '13–20 lutego · 4 osoby · autem z Poznania'),
  dates: z.object({ start: ISODate, end: ISODate }),
  locale: z.enum(['en']).default('en'),
  /** IANA zone of the destination, used for "today" and the countdown. */
  timezone: z
    .string()
    .max(64)
    .optional()
    .meta({ examples: ['Europe/Rome'] }),
  origin: z.string().trim().max(60).optional(),
  party_label: z.string().trim().max(40).optional(),
  /** Set by the server on publish; shown as "stan na" next to the sources. */
  updated_at: z.iso.datetime({ offset: true }).optional(),
});

export const TripDocumentBase = z.object({
  version: z.literal(1),
  meta: TripMeta,
  theme: Theme,
  places: z.array(Place).max(300).default([]),
  days: z.array(Day).min(1).max(60),
  modules: z.array(Module).max(16).default([]),
  tabs: z.array(Tab).max(MAX_TABS).default([]),
  sources: z.array(Source).max(80).default([]),
});

type Base = z.infer<typeof TripDocumentBase>;

/** Cross-field checks: references must resolve, dates must line up. */
export function checkTripReferences(doc: Base, ctx: z.RefinementCtx): void {
  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: 'custom', path, message });
  const { start, end } = doc.meta.dates;
  if (start > end) issue(['meta', 'dates', 'end'], `End (${end}) is before start (${start})`);

  const placeIds = new Set(doc.places.map((p) => p.id));
  const sourceIds = new Set(doc.sources.map((s) => s.id));
  const moduleIds = new Set<string>();

  const dupes = (ids: string[], path: (string | number)[], what: string) => {
    const seen = new Set<string>();
    ids.forEach((id, i) => {
      if (seen.has(id)) issue([...path, i, 'id'], `Duplicate ${what} id: "${id}"`);
      seen.add(id);
    });
  };
  dupes(
    doc.places.map((p) => p.id),
    ['places'],
    'place',
  );
  dupes(
    doc.sources.map((s) => s.id),
    ['sources'],
    'source',
  );
  dupes(
    doc.modules.map((m) => m.id),
    ['modules'],
    'module',
  );
  dupes(
    doc.tabs.map((t) => t.id),
    ['tabs'],
    'tab',
  );
  for (const m of doc.modules) moduleIds.add(m.id);

  const checkSources = (refs: string[] | undefined, path: (string | number)[]) => {
    refs?.forEach((r, i) => {
      if (!sourceIds.has(r))
        issue([...path, 'source_ids', i], `No source "${r}" in sources[]. Add it or remove the reference`);
    });
  };
  const checkItems = (items: Item[], path: (string | number)[]) =>
    items.forEach((it, i) => {
      if (it.place_id && !placeIds.has(it.place_id))
        issue([...path, i, 'place_id'], `No place "${it.place_id}" in places[]`);
      checkSources(it.source_ids, [...path, i]);
    });

  const checkAmount = (x: { amount?: number; currency?: string }, path: (string | number)[]) => {
    if (x.amount !== undefined && !x.currency)
      issue([...path, 'currency'], 'An amount needs its currency (ISO 4217, e.g. "PLN")');
  };

  let prev = '';
  doc.days.forEach((d, di) => {
    const p = ['days', di];
    if (d.date < start || d.date > end)
      issue([...p, 'date'], `Date ${d.date} is outside the trip dates ${start}…${end}`);
    if (d.date <= prev)
      issue([...p, 'date'], `Days must be in order without repeats (${d.date} after ${prev})`);
    prev = d.date;
    const keys = d.variants.map((v) => v.key);
    const expected = ['A', 'B', 'C'].slice(0, keys.length);
    if (keys.join() !== expected.join())
      issue(
        [...p, 'variants'],
        `Variants must have keys ${expected.join(', ')} in this order (got: ${keys.join(', ')})`,
      );
    d.variants.forEach((v, vi) => {
      checkItems(v.items, [...p, 'variants', vi, 'items']);
    });
    if (d.fixed) checkItems(d.fixed.items, [...p, 'fixed', 'items']);
    if (d.after) checkItems(d.after.items, [...p, 'after', 'items']);
  });

  doc.modules.forEach((m, mi) => {
    const p = ['modules', mi];
    switch (m.type) {
      case 'checklist':
        dupes(
          m.items.map((x) => x.id),
          [...p, 'items'],
          'checklist item',
        );
        m.items.forEach((x, i) => {
          checkSources(x.source_ids, [...p, 'items', i]);
        });
        break;
      case 'food':
        checkSources(m.source_ids, p);
        m.venues?.items.forEach((x, i) => {
          checkSources(x.source_ids, [...p, 'venues', 'items', i]);
          if (x.place_id && !placeIds.has(x.place_id))
            issue([...p, 'venues', 'items', i, 'place_id'], `No place "${x.place_id}" in places[]`);
        });
        break;
      case 'info_cards':
        m.cards.forEach((c, i) => {
          checkSources(c.source_ids, [...p, 'cards', i]);
        });
        break;
      case 'route':
        m.legs.forEach((l, i) => {
          checkSources(l.source_ids, [...p, 'legs', i]);
        });
        break;
      case 'tickets':
        m.items.forEach((x, i) => {
          checkSources(x.source_ids, [...p, 'items', i]);
          checkAmount(x, [...p, 'items', i]);
        });
        break;
      case 'offers':
        if (m.budget) checkAmount(m.budget, [...p, 'budget']);
        m.sections.forEach((sec, si) => {
          sec.items.forEach((x, i) => {
            checkAmount(x, [...p, 'sections', si, 'items', i]);
          });
        });
        break;
      case 'sources':
        if (doc.sources.length === 0) issue(p, 'The sources module needs at least one entry in sources[]');
        break;
      case 'places':
        if (doc.places.length === 0) issue(p, 'The places module needs at least one place in places[]');
        break;
    }
  });

  const used = new Map<string, string>();
  doc.tabs.forEach((t, ti) => {
    t.modules.forEach((mid, i) => {
      if (!moduleIds.has(mid)) issue(['tabs', ti, 'modules', i], `No module "${mid}" in modules[]`);
      const other = used.get(mid);
      if (other) issue(['tabs', ti, 'modules', i], `Module "${mid}" is already in tab "${other}"`);
      used.set(mid, t.id);
    });
  });
  if (doc.tabs.length) {
    doc.modules.forEach((m, mi) => {
      if (!used.has(m.id))
        issue(['modules', mi, 'id'], `Module "${m.id}" is not in any tab (tabs[].modules)`);
    });
  }
}

export const TripDocument = TripDocumentBase.superRefine(checkTripReferences);

export type TripDocument = z.infer<typeof TripDocument>;
export type TripDocumentInput = z.input<typeof TripDocument>;
export type Day = z.infer<typeof Day>;
export type Variant = z.infer<typeof Variant>;
export type Place = z.infer<typeof Place>;
export type Tab = z.infer<typeof Tab>;
export type TripMeta = z.infer<typeof TripMeta>;
