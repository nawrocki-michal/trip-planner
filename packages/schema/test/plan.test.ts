import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Module, Money, TripDocument, TripPlan, tripPlanJsonSchema } from '../src/index.ts';

const schemaFile = new URL('../../../docs/plan.schema.json', import.meta.url);

describe('Money', () => {
  test('a text-only price is valid with nulls', () => {
    expect(Money.parse({ display: 'from 900 PLN', amount: null, currency: null, unit: null })).toBeTruthy();
    expect(Money.safeParse({ display: 'x', amount: 1, currency: 'PLN', unit: 'week' }).success).toBe(false);
  });
});

describe('numeric prices in modules', () => {
  const offers = (item: Record<string, unknown>) => ({
    id: 'offers',
    type: 'offers',
    sections: [{ kind: 'flight', items: [{ name: 'LOT', price: 'from 2,000 PLN', ...item }] }],
  });

  test('optional and backward compatible', () => {
    expect(Module.safeParse(offers({})).success).toBe(true);
    expect(Module.safeParse(offers({ amount: 2000, currency: 'PLN', unit: 'person' })).success).toBe(true);
    expect(Module.safeParse(offers({ currency: 'pln' })).success).toBe(false);
  });

  test('an amount without a currency is rejected in the trip', () => {
    const doc = JSON.parse(
      readFileSync(new URL('../../../fixtures/malediwy-2027.trip.json', import.meta.url), 'utf8'),
    );
    const m = doc.modules.find((x: { type: string }) => x.type === 'offers');
    delete m.sections[1].items[0].currency;
    const r = TripDocument.safeParse(doc);
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.path.join('.')).toMatch(/^modules\.\d+\.sections\.1\.items\.0\.currency$/);
  });
});

describe('TripPlan contract', () => {
  test('docs/plan.schema.json is up to date (UPDATE_PLAN_SCHEMA=1 rewrites it)', () => {
    const now = tripPlanJsonSchema();
    if (process.env.UPDATE_PLAN_SCHEMA) writeFileSync(schemaFile, `${JSON.stringify(now, null, 2)}\n`);
    // Compared as data: the file may be reformatted by Biome.
    expect(JSON.parse(readFileSync(schemaFile, 'utf8'))).toEqual(now);
  });

  test('plan_version is 1', () => {
    expect(TripPlan.shape.plan_version.value).toBe(1);
  });
});
