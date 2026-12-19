import { activeModules, type Brief } from '@trip-planner/schema';
import { describe, expect, test } from 'vitest';
import {
  type Answer,
  applyAnswers,
  briefText,
  createBrief,
  defaultFor,
  evaluateTraps,
  loadData,
  nextQuestions,
  questionsText,
  recordAsked,
} from '../src/index.ts';

const now = new Date('2026-10-24T10:00:00Z');

/** Plays a conversation: each step = answers to the previous round → ids of the next round. */
function conversation(description: string) {
  let brief: Brief = createBrief({ id: 'b', tripId: 't', description, now });
  const rounds: string[][] = [];
  const answer = (answers: Answer[]) => {
    const r = applyAnswers(brief, answers, { now });
    expect(r.problems).toEqual([]);
    brief = r.brief;
    const n = nextQuestions(brief);
    brief = recordAsked(
      brief,
      n.questions.map((q) => q.id),
      now,
    );
    rounds.push(n.questions.map((q) => q.id));
    return n;
  };
  return {
    answer,
    rounds,
    get brief() {
      return brief;
    },
  };
}

describe('Kronplatz 2027 (onboarding §14)', () => {
  test('from "skiing in the Dolomites in February" to a ready brief', () => {
    const c = conversation('Skiing in the Dolomites in February, 4 people.');
    // start_trip: the model extracts what the user said
    let n = c.answer([
      { field: 'destination', value: { name: 'Dolomity', countries: ['IT'] } },
      { field: 'dates', value: { month: '2027-02', flexible: true } },
      { field: 'party', value: { adults: 4 } },
      { field: 'trip_types', value: ['ski'], status: 'inferred' },
    ]);
    expect(n.stage).toBe('details');
    // Only the month: exact days are proposed (assumed), not asked. Round 1: from where and how, stay
    expect(c.brief.fields.dates).toMatchObject({
      value: { start: '2027-02-06', end: '2027-02-13' },
      status: 'assumed',
    });
    expect(c.rounds.at(-1)).toEqual(['R4', 'R5', 'O3']);

    c.answer([
      { field: 'dates', value: { start: '2027-02-13', end: '2027-02-20' } },
      { field: 'travel.origin', value: 'Poznań' },
      { field: 'travel.mode', value: 'car' },
      { field: 'budget', value: { level: 'medium', amount: 6000, currency: 'PLN', per: 'person' } },
      { field: 'stays', value: { status: 'booked', bases: [{ name: 'Hotel Rosenhof', town: 'Bruneck' }] } },
    ]);
    // By car abroad: the route decides vignettes; the route module needs drivers
    expect(c.rounds.at(-1)).toEqual(['R4a', 'R4b']);

    c.answer([
      { field: 'travel.transit_countries', value: ['DE', 'AT'] },
      { field: 'road.drivers', value: 2 },
    ]);
    // Round 2 (T-SKI, per person) + one optional ski question in the free slot
    expect(c.rounds.at(-1)).toEqual(['T-SKI-1', 'T-SKI-2', 'T-SKI-3', 'T-SKI-4']);

    c.answer([
      {
        field: 'ski.equipment',
        value: [
          { who: 'Ania', value: 'ski' },
          { who: 'Tomek', value: 'ski' },
          { who: 'Kasia', value: 'snowboard' },
          { who: 'Piotr', value: 'snowboard' },
        ],
      },
      {
        field: 'ski.level',
        value: [
          { who: 'Ania', value: 'red' },
          { who: 'Tomek', value: 'red' },
          { who: 'Kasia', value: 'red' },
          { who: 'Piotr', value: 'blue' },
        ],
      },
      { field: 'ski.pass', dont_know: true },
    ]);
    // Round 3 (R3a + O1): "Anyone with a diet or other needs?"
    expect(c.rounds.at(-1)).toEqual(['R3a', 'O1']);

    n = c.answer([
      { field: 'party.special_needs', value: true },
      { field: 'constraints.diet', value: [{ who: 'Kasia', diet: 'celiac' }] },
    ]);
    expect(n.stage).toBe('ready');
    expect(n.questions).toEqual([]);
    expect(n.completeness).toBeGreaterThanOrEqual(85);

    const b = c.brief;
    expect(b.fields['ski.pass']).toMatchObject({ value: 'help me choose', status: 'assumed' });
    expect(b.fields['style.variants']).toMatchObject({ value: 3, status: 'assumed' });
    // coeliac → food + phrases; car → route
    expect(activeModules(b).sort()).toEqual([
      'checklist',
      'food',
      'info_cards',
      'phrases',
      'route',
      'sources',
    ]);
    // Traps go straight to the list, no questions
    const traps = evaluateTraps(b).map((t) => t.rule_id);
    expect(traps).toEqual(
      expect.arrayContaining([
        'at-vignette',
        'at-brenner-toll',
        'it-ski-liability',
        'at-winter-tyres',
        'alps-snow-chains',
        'diet-confirm-stay',
        'long-drive-drivers',
      ]),
    );
    expect(traps).not.toContain('cz-vignette');
    expect(briefText(b, evaluateTraps(b))).toContain('Diet: Kasia: coeliac disease (confirmed)');
  });
});

describe('other trips', () => {
  test('city break by plane: city branch, tickets need bookings, no route', () => {
    const c = conversation('Lisbon in May, just the two of us');
    c.answer([
      { field: 'destination', value: { name: 'Lizbona', countries: ['PT'] } },
      { field: 'dates', value: { start: '2027-05-06', end: '2027-05-09' } },
      { field: 'party', value: { adults: 2 } },
      { field: 'trip_types', value: ['city'] },
      { field: 'travel.origin', value: 'Warszawa' },
      { field: 'travel.mode', value: 'plane' },
      { field: 'stays', value: { status: 'booked', bases: [{ name: 'Alfama Loft' }] } },
    ]);
    expect(c.rounds.at(-1)).toEqual(expect.arrayContaining(['T-CITY-1', 'T-CITY-2']));
    expect(c.rounds.flat()).not.toContain('R4a');
    expect(activeModules(c.brief)).toContain('tickets');
    expect(activeModules(c.brief)).not.toContain('route');
  });

  test('kids switch on T-KIDS and the documents trap', () => {
    const c = conversation('Croatia with kids');
    c.answer([
      { field: 'destination', value: { name: 'Makarska', countries: ['HR'] } },
      { field: 'dates', value: { start: '2027-07-10', end: '2027-07-20' } },
      { field: 'party', value: { adults: 2, children: [{ age: 3 }, { age: 7 }] } },
      { field: 'trip_types', value: ['beach'] },
      { field: 'travel.origin', value: 'Kraków' },
      { field: 'travel.mode', value: 'car' },
      { field: 'stays', value: { status: 'booked', bases: [] } },
      { field: 'travel.transit_countries', value: ['CZ', 'AT', 'SI'] },
      { field: 'road.drivers', value: 1 },
    ]);
    const asked = c.rounds.at(-1)!;
    expect(asked.some((id) => id.startsWith('T-BEACH') || id.startsWith('T-KIDS'))).toBe(true);
    const traps = evaluateTraps(c.brief).map((t) => t.rule_id);
    expect(traps).toEqual(
      expect.arrayContaining(['kids-documents', 'cz-vignette', 'at-vignette', 'si-vignette', 'hr-tolls']),
    );
    expect(traps).not.toContain('long-drive-drivers');
  });

  test('London: ETA, plug adapter, currency', () => {
    const c = conversation('London');
    c.answer([
      { field: 'destination', value: { name: 'Londyn', countries: ['GB'] } },
      { field: 'dates', value: { start: '2027-03-05', end: '2027-03-08' } },
      { field: 'party', value: { adults: 2 } },
    ]);
    const traps = evaluateTraps(c.brief);
    expect(traps.map((t) => t.rule_id)).toEqual(
      expect.arrayContaining(['uk-eta', 'plug-type-g', 'currency']),
    );
    expect(traps.find((t) => t.rule_id === 'currency')!.title).toBe('Local currency: GBP');
    expect(traps.map((t) => t.rule_id)).not.toContain('eu-ehic');
  });
});

describe('brief mechanics', () => {
  test('invalid answers come back with a path and an example, valid ones still apply', () => {
    const b = createBrief({ id: 'b', tripId: 't', now });
    const r = applyAnswers(
      b,
      [
        { field: 'dates', value: { start: '13.02.2027', end: '2027-02-20' } },
        { field: 'party', value: { adults: 4 } },
      ],
      { now },
    );
    expect(r.problems[0]).toMatchObject({ path: 'answers[0].value.start', example: '"2027-02-14"' });
    expect(r.brief.fields.party?.status).toBe('confirmed');
  });

  test('unknown keys are reported with the accepted ones instead of being dropped', () => {
    const r = applyAnswers(
      createBrief({ id: 'b', tripId: 't', now }),
      [{ field: 'destination', value: { name: 'Dolomity', country_codes: ['IT'] } }],
      { now },
    );
    expect(r.problems[0]?.path).toBe('answers[0].value');
    expect(r.problems[0]?.message).toContain('country_codes');
    expect(r.problems[0]?.message).toContain('countries');
    expect(r.brief.fields.destination).toBeUndefined();
  });

  test('core questions come first even when logistics has more dependents', () => {
    const c = conversation('Skiing in the Dolomites in February, 4 people');
    c.answer([
      { field: 'destination', value: { name: 'Dolomity', countries: ['IT'] }, status: 'inferred' },
      { field: 'trip_types', value: ['ski'] },
    ]);
    expect(c.rounds.at(-1)).toEqual(expect.arrayContaining(['R2', 'R3']));
    expect(c.rounds.at(-1)).not.toContain('R4');
  });

  test('"not sure" without a default leaves the field open', () => {
    const r = applyAnswers(
      createBrief({ id: 'b', tripId: 't', now }),
      [{ field: 'destination', dont_know: true }],
      {
        now,
      },
    );
    expect(r.skipped).toEqual(['destination']);
  });

  test('a question skipped twice falls back to its default', () => {
    let b = createBrief({ id: 'b', tripId: 't', now });
    b = recordAsked(b, ['R5', 'R5', 'R5'], now);
    expect(b.fields.stays).toMatchObject({ status: 'assumed', value: { status: 'searching' } });
  });

  describe('only the month is known (Malediwy, lipiec) – days are proposed, not asked', () => {
    const answer = (value: unknown) =>
      applyAnswers(
        createBrief({ id: 'b', tripId: 't', now }),
        [
          { field: 'destination', value: { name: 'Malediwy', countries: ['MV'] } },
          { field: 'party', value: { adults: 2 } },
          { field: 'dates', value },
        ],
        { now },
      ).brief;

    test('a week from the first Saturday, assumed, and R2 is not asked', () => {
      const b = answer({ month: '2027-07', flexible: true });
      expect(b.fields.dates).toMatchObject({
        value: { start: '2027-07-03', end: '2027-07-10', month: '2027-07' },
        status: 'assumed',
        source: 'default',
      });
      expect(nextQuestions(b).questions.map((q) => q.id)).not.toContain('R2');
    });

    test('"late March" starts in the last part of the month', () => {
      const b = answer({ month: '2027-03', part: 'late', length_days: 3 });
      expect(b.fields.dates?.value).toMatchObject({ start: '2027-03-27', end: '2027-03-29', part: 'late' });
    });

    test('the length the user gave is kept', () => {
      const b = answer({ month: '2027-07', length_days: 11 });
      expect(b.fields.dates?.value).toMatchObject({ start: '2027-07-03', end: '2027-07-13' });
    });

    test('"not sure" keeps the proposal and is not reported as skipped', () => {
      const r = applyAnswers(answer({ month: '2027-07' }), [{ field: 'dates', dont_know: true }], { now });
      expect(r.skipped).toEqual([]);
      expect(r.brief.fields.dates?.value).toMatchObject({ start: '2027-07-03' });
    });

    test('exact dates replace the proposal as confirmed', () => {
      const r = applyAnswers(
        answer({ month: '2027-07' }),
        [{ field: 'dates', value: { start: '2027-07-10', end: '2027-07-20' } }],
        { now },
      );
      expect(r.brief.fields.dates).toMatchObject({ status: 'confirmed', source: 'user' });
    });
  });

  describe('"not sure" never loops (only the destination is truly required)', () => {
    test('every required question but R1 and T-EVENT-1 has a default', () => {
      const d = loadData();
      const without = d.questions
        .filter((q) => q.required && q.fields.some((f) => defaultFor(q, f) === undefined))
        .map((q) => q.id);
      // R2: dates are proposed in code (month → week, nothing → next month)
      expect(without.sort()).toEqual(['R1', 'R2', 'T-EVENT-1']);
    });

    test('no idea when: a week next month, assumed', () => {
      const r = applyAnswers(
        createBrief({ id: 'b', tripId: 't', now }),
        [{ field: 'dates', dont_know: true }],
        {
          now,
        },
      );
      expect(r.skipped).toEqual([]);
      expect(r.brief.fields.dates).toMatchObject({
        value: { start: '2026-11-07', end: '2026-11-14', month: '2026-11' },
        status: 'assumed',
      });
    });

    test('a question with two fields takes both defaults (R4)', () => {
      const r = applyAnswers(
        createBrief({ id: 'b', tripId: 't', now }),
        [
          { field: 'travel.origin', dont_know: true },
          { field: 'travel.mode', dont_know: true },
        ],
        { now },
      );
      expect(r.brief.fields['travel.origin']?.value).toBe('Poland');
      expect(r.brief.fields['travel.mode']?.value).toBe('plane');
    });

    test('a question left unanswered is assumed the second time instead of asked again', () => {
      const c = conversation('Maldives');
      c.answer([
        { field: 'destination', value: { name: 'Malediwy', countries: ['MV'] } },
        { field: 'dates', value: { month: '2027-07' } },
        { field: 'party', value: { adults: 2 } },
        { field: 'trip_types', value: ['beach'] },
        { field: 'travel.origin', value: 'Warszawa' },
        { field: 'travel.mode', value: 'plane' },
        { field: 'stays', value: { status: 'searching' } },
        { field: 'budget', value: { level: 'medium' } },
      ]);
      expect(c.rounds.at(-1)).toContain('T-BEACH-1');
      c.answer([{ field: 'beach.water', value: ['snorkeling'] }]); // T-BEACH-1 ignored
      expect(c.brief.fields['beach.split']).toMatchObject({ status: 'assumed' });
    });
  });

  test('no special needs answers the diet question too', () => {
    const r = applyAnswers(
      createBrief({ id: 'b', tripId: 't', now }),
      [{ field: 'party.special_needs', value: false }],
      {
        now,
      },
    );
    expect(r.brief.fields['constraints.diet']).toMatchObject({ value: [], status: 'confirmed' });
  });

  test('text fallback numbers the questions and shows options', () => {
    const c = conversation('x');
    const n = c.answer([{ field: 'destination', value: { name: 'Rzym', countries: ['IT'] } }]);
    const text = questionsText(n);
    expect(text).toMatch(/^Stage: draft/);
    expect(text).toContain('1. ');
    expect(text).toContain('Never add your own');
  });
});
