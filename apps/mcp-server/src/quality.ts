import { activeModules, type Brief, fieldValue, type TripDocument } from '@trip-planner/schema';

/**
 * Content checks beyond the schema (Phase 4 quality checklist). Errors block publishing,
 * warnings are shown to the model so it can improve the trip before publishing.
 */
export interface QualityReport {
  errors: string[];
  warnings: string[];
}

const FACTS =
  /\d{1,2}[:.]\d{2}|\d+\s?(€|zł|pln|eur|chf|£|\$)|mandatory|compulsory|prohibited|forbidden|\bfines\b|penalt|opening hours/i;

export function checkQuality(doc: TripDocument, brief: Pick<Brief, 'fields'>): QualityReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const { start, end } = doc.meta.dates;

  const covered = new Set(doc.days.map((d) => d.date));
  const missing: string[] = [];
  for (let t = Date.parse(start); t <= Date.parse(end); t += 864e5) {
    const iso = new Date(t).toISOString().slice(0, 10);
    if (!covered.has(iso)) missing.push(iso);
  }
  if (doc.days.length === 0) errors.push('The plan has no days. Save the days with save_itinerary.');
  else if (missing.length > 1)
    warnings.push(`No plan for days: ${missing.join(', ')} (the return day may stay without a plan).`);

  if (fieldValue(brief, 'style.variants') === 3) {
    const thin = doc.days.filter((d) => d.kind !== 'travel' && d.variants.length < 2).map((d) => d.date);
    if (thin.length)
      warnings.push(`Days with a single variant (the style expects A/B/C): ${thin.join(', ')}.`);
  }

  const present = new Set(doc.modules.map((m) => m.type));
  // checklist, sources and places are built by the server (a checklist only when there are traps)
  for (const m of activeModules(brief))
    if (!present.has(m) && m !== 'sources' && m !== 'places' && m !== 'checklist')
      warnings.push(`The brief enables module "${m}", but it has no content. Save it with save_module.`);

  if (doc.sources.length === 0)
    warnings.push('No sources. Facts (opening hours, prices, rules) must have an entry in sources.');

  for (const m of doc.modules) {
    if (m.type !== 'info_cards') continue;
    m.cards.forEach((c, i) => {
      const text = [
        ...(c.stats?.map((s) => `${s.value} ${s.label}`) ?? []),
        ...(c.bullets ?? []),
        ...(c.body ?? []),
      ].join(' ');
      if (FACTS.test(text) && !c.source_ids?.length)
        warnings.push(
          `Card "${c.title ?? `${m.id}[${i}]`}" states facts (hours, prices, rules) without source_ids.`,
        );
    });
  }

  for (const m of doc.modules) {
    if (m.type !== 'offers') continue;
    const unsourced = m.sections.flatMap((s) =>
      s.items.filter((x) => x.price && !x.source_ids?.length && !m.source_ids?.length).map((x) => x.name),
    );
    if (unsourced.length)
      warnings.push(`Offers with a price but no source: ${unsourced.join(', ')}. Add source_ids.`);
    if (fieldValue(brief, 'stays')?.status === 'searching' && !m.sections.some((s) => s.kind === 'stay'))
      warnings.push(
        'Accommodation is not booked, but the offers have no "stay" section with places to stay.',
      );
  }

  const unsourcedItems = doc.days.flatMap((d) =>
    d.variants.flatMap((v) =>
      v.items
        .filter((it) => /\d+\s?(€|zł|pln|eur|chf|£|\$)/i.test(it.text) && !it.source_ids?.length)
        .map(() => d.date),
    ),
  );
  if (unsourcedItems.length)
    warnings.push(
      `Prices in the plan without a source (days: ${[...new Set(unsourcedItems)].join(', ')}). Add source_ids.`,
    );

  return { errors, warnings };
}
