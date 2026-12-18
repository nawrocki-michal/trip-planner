import { type Brief, COUNTRIES, fieldValue } from '@trip-planner/schema';
import type { Lookup } from './conditions.ts';

/** Users start in Poland in the MVP; "abroad" and currency are relative to this. */
export const HOME_COUNTRY = 'PL';
const EHIC = new Set(['IS', 'NO', 'LI', 'CH']);
const DIET_LABELS: Record<string, string> = {
  celiac: 'coeliac',
  gluten_free: 'gluten-free',
  vegetarian: 'vegetarian',
  vegan: 'vegan',
  lactose_free: 'lactose-free',
  nut_allergy: 'nut allergy',
  seafood_allergy: 'seafood allergy',
  halal: 'halal',
  kosher: 'kosher',
  other: 'other',
};

function tripMonths(b: Pick<Brief, 'fields'>): number[] {
  const d = fieldValue(b, 'dates');
  if (!d) return [];
  if (d.start && d.end) {
    const months: number[] = [];
    const cur = new Date(`${d.start.slice(0, 7)}-01T00:00:00Z`);
    const end = new Date(`${d.end.slice(0, 7)}-01T00:00:00Z`);
    for (let i = 0; cur <= end && i < 24; i++) {
      months.push(cur.getUTCMonth() + 1);
      cur.setUTCMonth(cur.getUTCMonth() + 1);
    }
    return months;
  }
  return d.month ? [Number(d.month.slice(5, 7))] : [];
}

/** Which brief fields each fact is computed from (for scoring how much a field matters). */
export const FACT_FIELDS: Record<string, string[]> = {
  countries: ['destination', 'travel.transit_countries'],
  dest_countries: ['destination'],
  transit_countries: ['travel.transit_countries'],
  abroad: ['destination'],
  months: ['dates'],
  winter: ['dates'],
  dest_ehic: ['destination'],
  dest_non_eu: ['destination'],
  dest_plugs: ['destination'],
  dest_foreign_currency: ['destination'],
  dest_currency: ['destination'],
  has_kids: ['party'],
  has_diet: ['constraints.diet'],
  diet_label: ['constraints.diet'],
};

/** Derived values used by conditions (onboarding §9): computed, never stored. */
export function computeFacts(b: Pick<Brief, 'fields'>): Record<string, unknown> {
  const dest = fieldValue(b, 'destination')?.countries ?? [];
  const transit = fieldValue(b, 'travel.transit_countries') ?? [];
  const countries = [...new Set([...dest, ...transit])];
  const months = tripMonths(b);
  const info = dest.map((c) => COUNTRIES[c]).filter((x) => x !== undefined);
  const diets = fieldValue(b, 'constraints.diet') ?? [];
  const party = fieldValue(b, 'party');
  const currencies = [...new Set(info.map((c) => c.currency))].filter((c) => c !== 'EUR' && c !== 'PLN');
  return {
    countries,
    dest_countries: dest,
    transit_countries: transit,
    abroad: dest.some((c) => c !== HOME_COUNTRY),
    months,
    winter: months.some((m) => m >= 11 || m <= 4),
    dest_ehic: dest.length > 0 && dest.every((c) => COUNTRIES[c]?.eu || EHIC.has(c)),
    dest_non_eu: dest.some((c) => (COUNTRIES[c] ? !COUNTRIES[c].eu : true)),
    dest_plugs: [...new Set(info.flatMap((c) => c.plug.split('/')))],
    dest_foreign_currency: currencies.length > 0,
    dest_currency: currencies.join(', '),
    has_kids: (party?.children.length ?? 0) > 0,
    has_diet: diets.length > 0,
    diet_label: [...new Set(diets.map((d) => DIET_LABELS[d.diet] ?? d.diet))].join(', '),
  };
}

export function lookupFor(b: Pick<Brief, 'fields'>): Lookup {
  let facts: Record<string, unknown> | undefined;
  return {
    field: (id) => {
      const f = b.fields[id];
      return f && f.status !== 'unknown' ? f.value : undefined;
    },
    fact: (id) => {
      facts ??= computeFacts(b);
      return facts[id];
    },
  };
}
