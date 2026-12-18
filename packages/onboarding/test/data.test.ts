import { FIELD_IDS } from '@trip-planner/schema';
import { expect, test } from 'vitest';
import { evaluate, loadData } from '../src/index.ts';

test('onboarding data loads and is consistent', () => {
  const d = loadData();
  expect(d.questions.length).toBeGreaterThan(40);
  expect(d.rules.length).toBeGreaterThanOrEqual(20);
  // ids from docs/onboarding.md
  for (const id of ['R1', 'R2', 'R3', 'R3a', 'R4', 'R5', 'R6', 'O1', 'O5', 'S1', 'S5', 'M1', 'M4', 'T-SKI-1'])
    expect(d.questions.map((q) => q.id)).toContain(id);
  // every brief field can be asked about
  const asked = new Set(d.questions.flatMap((q) => q.fields));
  expect(FIELD_IDS.filter((f) => !asked.has(f))).toEqual([]);
  // rules with facts carry https sources
  for (const r of d.rules)
    if (!r.advice) expect(r.sources.every((s) => s.url.startsWith('https://'))).toBe(true);
});

test('conditions', () => {
  const l = {
    field: (id: string) => ({ 'travel.mode': 'car', trip_types: ['ski'] })[id],
    fact: () => undefined,
  };
  expect(evaluate({ field: 'travel.mode', eq: 'car' }, l)).toBe(true);
  expect(evaluate({ field: 'trip_types', includes_any: ['city', 'ski'] }, l)).toBe(true);
  expect(evaluate({ not: { field: 'x', known: true } }, l)).toBe(true);
  expect(
    evaluate(
      {
        all: [
          { field: 'travel.mode', eq: 'car' },
          { field: 'trip_types', includes: 'beach' },
        ],
      },
      l,
    ),
  ).toBe(false);
});
