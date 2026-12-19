import { readdirSync, readFileSync } from 'node:fs';
import { applyAnswers, createBrief } from '@trip-planner/onboarding';
import { type Brief, TripDocument, TripPlan } from '@trip-planner/schema';
import { describe, expect, test } from 'vitest';
import { assumptions, money, nextActions, plainText, projectPlan } from '../src/plan.ts';

const dir = new URL('../../../fixtures/', import.meta.url);
const FIXTURES = readdirSync(dir).filter((f) => f.endsWith('.trip.json'));
const load = (name: string) => TripDocument.parse(JSON.parse(readFileSync(new URL(name, dir), 'utf8')));
const now = new Date('2026-12-18T10:00:00Z');

function brief(): Brief {
  const b = createBrief({ id: 'b', tripId: 't', now });
  const r = applyAnswers(
    b,
    [
      { field: 'destination', value: { name: 'Maldives', countries: ['MV'] } },
      { field: 'party', value: { adults: 2, children: [{ age: 5 }] } },
      { field: 'trip_types', value: ['beach'], status: 'inferred' },
      { field: 'travel.mode', value: 'plane' },
      { field: 'budget', value: { level: 'medium', amount: 8000, currency: 'PLN', per: 'person' } },
      { field: 'constraints.diet', value: [{ who: 'Ola', diet: 'celiac' }] },
    ],
    { now, source: 'user' },
  ).brief;
  // An origin the server assumed by default (never heard from the user).
  r.fields['travel.origin'] = {
    value: 'Warsaw',
    status: 'assumed',
    source: 'default',
    updated_at: now.toISOString(),
  };
  r.fields['style.pace'] = { value: null, status: 'unknown', updated_at: now.toISOString() };
  return r;
}

const project = (doc: TripDocument, b: Brief = brief()) =>
  projectPlan({ trip_id: 't', brief: b, doc, status: 'draft', version: null, url: null, now });

/** Every string in the plan except addresses (url fields may contain anything https). */
function texts(x: unknown, key = ''): string[] {
  if (typeof x === 'string') return key === 'url' || key === 'href' ? [] : [x];
  if (Array.isArray(x)) return x.flatMap((v) => texts(v, key));
  if (x && typeof x === 'object') return Object.entries(x).flatMap(([k, v]) => texts(v, k));
  return [];
}

describe('projection brief + trip document → TripPlan', () => {
  test.each(FIXTURES)('%s exports a valid plan without markup', (name) => {
    const plan = project(load(name));
    const r = TripPlan.safeParse(plan);
    if (!r.success) throw new Error(JSON.stringify(r.error.issues.slice(0, 3)));
    for (const s of texts(plan)) {
      expect(s, name).not.toMatch(/<[a-z/!]/i);
      expect(s, name).not.toContain('**');
      expect(s, name).not.toMatch(/\]\(/);
    }
    // No presentation layer.
    expect(plan).not.toHaveProperty('theme');
    expect(plan).not.toHaveProperty('tabs');
  });

  test('days keep the A/B/C options and plain text', () => {
    const doc = load('kronplatz-2027.trip.json');
    const plan = project(doc);
    expect(plan.days).toHaveLength(doc.days.length);
    expect(plan.days[1]!.variants.map((v) => v.key)).toEqual(doc.days[1]!.variants.map((v) => v.key));
    expect(plainText('**Gondola** and [map](https://www.kronplatz.com/)')).toBe(
      'Gondola and map (https://www.kronplatz.com/)',
    );
  });

  test('trip facts come from the brief', () => {
    const plan = project(load('malediwy-2027.trip.json'));
    expect(plan.trip).toMatchObject({
      destination: { name: 'Maldives', countries: ['MV'] },
      travel_mode: 'plane',
      origin: 'Warsaw',
      party: { adults: 2, children_ages: [5] },
      diets: [{ who: 'Ola', diet: 'celiac', note: null }],
      budget: { level: 'medium', amount: 8000, currency: 'PLN', per: 'person' },
    });
  });
});

describe('money', () => {
  test('a price with a number gives the number, a text-only price gives amount null', () => {
    const plan = project(load('malediwy-2027.trip.json'));
    expect(plan.logistics.budget_estimate).toEqual({
      display: '≈ PLN 7,000',
      amount: 7000,
      currency: 'PLN',
      unit: 'person',
    });
    expect(plan.logistics.flights[0]!.price).toEqual({
      display: 'from PLN 3,269/person',
      amount: 3269,
      currency: 'PLN',
      unit: 'person',
    });
    // Never parsed out of the text.
    expect(plan.logistics.stays[1]!.price).toEqual({
      display: 'USD 60–120/night',
      amount: null,
      currency: null,
      unit: null,
    });
    expect(money(undefined, {})).toBeNull();
  });
});

describe('assumptions', () => {
  test('assumed and inferred fields only', () => {
    const b = brief();
    const a = assumptions(b);
    const fields = a.map((x) => x.field);
    expect(fields).toEqual(expect.arrayContaining(['trip_types', 'travel.origin']));
    // Defaults the onboarding engine filled are assumptions too; what the user said is not.
    for (const f of fields) expect(['assumed', 'inferred']).toContain(b.fields[f]!.status);
    expect(fields).not.toContain('destination');
    expect(fields).not.toContain('style.pace');
    expect(a.find((x) => x.field === 'travel.origin')).toEqual({
      field: 'travel.origin',
      value: 'Warsaw',
      status: 'assumed',
      source: 'default',
    });
  });
});

describe('next_actions', () => {
  const tickets = (items: object[]) => ({
    assumptions: [],
    checklist: [
      { id: 'vignette', title: 'Vignette', note: null, rule_id: 'at-vignette', source_ids: [] },
      { id: 'diet-card', title: 'Diet card', note: null, rule_id: 'diet-cards', source_ids: [] },
      { id: 'own', title: 'Sunscreen', note: null, rule_id: null, source_ids: [] },
    ],
    logistics: {
      budget_estimate: null,
      stays: [],
      activities: [],
      flights: [
        { id: 'flight-1', name: 'LOT', area: null, url: null, price: null, note: null, source_ids: [] },
      ],
      tickets: items as never,
    },
  });
  const ticket = (id: string, status: string, book_by: string | null) => ({
    id,
    title: id,
    status,
    date: null,
    time: null,
    book_by,
    url: null,
    price: null,
    note: null,
    source_ids: [],
  });

  test('booking needs approval, a price check does not, due_by = book_by', () => {
    const actions = nextActions(
      tickets([ticket('museum', 'to_book', '2027-04-30'), ticket('flight', 'booked', null)]),
    );
    expect(actions.find((a) => a.kind === 'book')).toEqual({
      id: 'book-museum',
      kind: 'book',
      title: 'Book: museum',
      due_by: '2027-04-30',
      requires_approval: true,
      refs: ['museum'],
    });
    expect(actions.filter((a) => a.kind === 'book')).toHaveLength(1);
    expect(actions.find((a) => a.kind === 'check_price')).toMatchObject({
      requires_approval: false,
      refs: ['flight-1'],
    });
    // Only checklist items from trap rules; approval only where the rule data says it costs money
    // or needs personal data (a vignette yes, a diet card no).
    expect(actions.filter((a) => a.kind === 'arrange')).toEqual([
      expect.objectContaining({ refs: ['vignette'], requires_approval: true }),
      expect.objectContaining({ refs: ['diet-card'], requires_approval: false }),
    ]);
  });

  test('every assumption becomes a question for the user', () => {
    const plan = project(load('lizbona-2027.trip.json'));
    const confirm = plan.next_actions.filter((a) => a.kind === 'confirm');
    expect(confirm.map((a) => a.refs[0])).toEqual(plan.assumptions.map((a) => a.field));
    expect(confirm.map((a) => a.refs[0])).toEqual(expect.arrayContaining(['travel.origin', 'trip_types']));
    expect(confirm.every((a) => !a.requires_approval)).toBe(true);
    expect(confirm.find((a) => a.refs[0] === 'travel.origin')!.title).toContain('Warsaw');
    // Lisbon tickets "to_book" with their book_by date.
    expect(plan.next_actions).toContainEqual(
      expect.objectContaining({ id: 'book-jeronimos', due_by: '2027-04-30', requires_approval: true }),
    );
  });
});
