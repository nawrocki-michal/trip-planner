import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { MODULE_TYPES, TripDocument, validate } from '../src/index.ts';

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../../../fixtures/${name}`, import.meta.url), 'utf8'));

const ALL = readdirSync(new URL('../../../fixtures/', import.meta.url)).filter((f) =>
  f.endsWith('.trip.json'),
);

test.each(ALL)('fixture %s validates', (name) => {
  const r = validate(TripDocument, fixture(name));
  if (!r.ok) throw new Error(r.text);
});

// Fixtures are published as public demos: links must point to real pages, not made-up ids.
test.each(ALL)('fixture %s has no placeholder links', (name) => {
  const urls = JSON.stringify(fixture(name)).match(/https:\/\/[^"\s)]+/g) ?? [];
  for (const u of urls) {
    expect(u, name).not.toMatch(/example\.(com|org)|placeholder|\/video\/\d*0{6,}\d*$/);
  }
});

test('there are fixtures for every module type and implemented scene', () => {
  const docs = ALL.map((n) => TripDocument.parse(fixture(n)));
  const types = new Set(docs.flatMap((d) => d.modules.map((m) => m.type)));
  expect([...types].sort()).toEqual([...MODULE_TYPES].sort());
  expect(new Set(docs.map((d) => d.theme.scene))).toEqual(new Set(['mountains', 'city', 'sea']));
});

describe('TripDocument', () => {
  test('golden fixture: Kronplatz 2027 validates', () => {
    const r = validate(TripDocument, fixture('kronplatz-2027.trip.json'));
    if (!r.ok) throw new Error(r.text);
    expect(r.data.days).toHaveLength(7);
    expect(r.data.tabs.map((t) => t.id)).toEqual(['lista', 'jedzenie', 'info']);
  });

  test('second fixture: Lizbona 2027 (other modules) validates', () => {
    const r = validate(TripDocument, fixture('lizbona-2027.trip.json'));
    if (!r.ok) throw new Error(r.text);
    expect(r.data.modules.map((m) => m.type)).toEqual([
      'checklist',
      'tickets',
      'phrases',
      'info_cards',
      'sources',
    ]);
  });

  test('errors carry path, reason and an example', () => {
    const doc = fixture('kronplatz-2027.trip.json');
    doc.days[1].date = '14.02.2027';
    doc.days[2].variants[0].items[0].chips = [{ label: 'X', kind: 'green' }];
    const r = validate(TripDocument, doc);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const date = r.problems.find((p) => p.path === 'days[1].date');
    expect(date?.example).toBe('"2027-02-14"');
    const chip = r.problems.find((p) => p.path === 'days[2].variants[0].items[0].chips[0].kind');
    expect(chip?.example).toContain('blue');
    expect(r.text).toContain('days[1].date');
  });

  test('cross references are checked', () => {
    const doc = fixture('kronplatz-2027.trip.json');
    doc.days[1].variants[0].items[0].source_ids = ['nope'];
    doc.tabs[0].modules = ['missing'];
    doc.days[3].variants = [doc.days[3].variants[1]];
    const r = validate(TripDocument, doc);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const paths = r.problems.map((p) => p.path);
    expect(paths).toContain('days[1].variants[0].items[0].source_ids[0]');
    expect(paths).toContain('tabs[0].modules[0]');
    expect(paths).toContain('days[3].variants');
    expect(paths).toContain('modules[0].id');
  });

  test('day outside the trip dates is rejected', () => {
    const doc = fixture('kronplatz-2027.trip.json');
    doc.days[6].date = '2027-03-01';
    const r = validate(TripDocument, doc);
    expect(r.ok).toBe(false);
  });
});
