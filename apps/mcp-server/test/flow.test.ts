import { formatDateRange } from '@trip-planner/i18n';
import { keys } from '@trip-planner/publish';
import { TripDocument, type TripDocumentInput } from '@trip-planner/schema';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import kronplatz from '../../../fixtures/kronplatz-2027.trip.json' with { type: 'json' };
import { connect, FakeGeocoder, startServer } from './helpers.ts';

let srv: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  srv = await startServer({
    geocoder: new FakeGeocoder({
      'Punta Cana': {
        name: 'Punta Cana',
        lat: 18.74,
        lng: -70.16,
        category: 'other',
        country: 'DO',
      },
      Grazianihütte: {
        name: 'Berggasthof Graziani',
        lat: 46.739,
        lng: 11.958,
        category: 'food',
        address: 'Kronplatz, Italy',
      },
    }),
    fetch: async (input) => {
      const u = new URL(String(input));
      if (u.hostname === 'www.tiktok.com' && u.pathname === '/oembed')
        return Response.json({
          title: 'Best lunch on Kronplatz 🍝 Grazianihütte #kronplatz #skiing #food',
          author_unique_id: 'skiguide',
          thumbnail_url: 'https://p16-sign.tiktokcdn-eu.com/thumb.jpeg',
        });
      if (u.hostname.endsWith('tiktokcdn-eu.com'))
        return new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
          headers: { 'content-type': 'image/jpeg' },
        });
      return new Response('nope', { status: 404 });
    },
  });
});
afterAll(() => srv.close());

const fx = structuredClone(kronplatz) as unknown as TripDocumentInput & {
  days: TripDocumentInput['days'];
  modules: NonNullable<TripDocumentInput['modules']>;
};
const mod = (id: string) => fx.modules.find((m) => m.id === id)!;
const LEADS = new Set([
  'start_trip',
  'update_brief',
  'get_next_questions',
  'show_brief',
  'get_planning_context',
  'save_itinerary',
  'save_module',
  'update_day',
  'preview_app',
  'publish_app',
  'export_plan',
]);

describe('from the first message to a published link (Kronplatz)', () => {
  test('full loop over MCP', async () => {
    const { client, call: rawCall } = await connect(srv.url);
    // Every tool must answer with readable text (hosts without MCP Apps).
    const used = new Set<string>();
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const r = await rawCall(name, args);
      expect(r.text.trim().length, `${name} text`).toBeGreaterThan(15);
      // The server leads: every step of the main flow says what to do next.
      if (LEADS.has(name)) expect(r.data.next_step, `${name} next_step`).toEqual(expect.any(String));
      used.add(name);
      return r;
    };

    // Onboarding
    const start = await call('start_trip', {
      description: 'Skiing in the Dolomites in February, 4 people.',
      known: [
        { field: 'destination', value: { name: 'Kronplatz', countries: ['IT'], lat: 46.74, lng: 11.96 } },
        { field: 'dates', value: { month: '2027-02', flexible: true } },
        { field: 'party', value: { adults: 4 } },
        { field: 'trip_types', value: ['ski'], status: 'inferred' },
      ],
    });
    expect(start.isError).toBe(false);
    const trip_id = start.data.trip_id as string;
    // Only the month: the server proposes the days (assumed) instead of asking for them.
    expect((start.data.questions as { id: string }[]).map((q) => q.id)).toEqual(['R4', 'R5', 'O3']);
    expect(start.text).toContain(`I assumed ${formatDateRange('2027-02-06', '2027-02-13')}`);
    // Jumping from draft straight to details still records the first-value stage (funnel metrics).
    expect(srv.repo.tripEvents.filter((e) => e.trip_id === trip_id).map((e) => e.kind)).toEqual([
      'started',
      'core_done',
      'details',
    ]);
    expect(start.text).toContain('Value formats');

    const bad = await call('update_brief', {
      trip_id,
      answers: [{ field: 'dates', value: { start: '13.02.2027', end: '2027-02-20' } }],
    });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('answers[0].value.start');
    expect(bad.text).toContain('"2027-02-14"');

    let r = await call('update_brief', {
      trip_id,
      answers: [
        { field: 'dates', value: { start: '2027-02-13', end: '2027-02-20' } },
        { field: 'travel.origin', value: 'Poznań' },
        { field: 'travel.mode', value: 'car' },
        {
          field: 'stays',
          value: { status: 'booked', bases: [{ name: 'Hotel', town: 'Bruneck', lat: 46.796, lng: 11.937 }] },
        },
        { field: 'budget', value: { level: 'medium', amount: 6000, currency: 'PLN', per: 'person' } },
      ],
    });
    // Hotel booked and by car: nothing to propose, so no offers module.
    expect(r.data.questions as { id: string }[]).not.toContainEqual(expect.objectContaining({ id: 'O3' }));
    expect(r.data.outline).toBe('Trip outline: 8 days – 1 travel day, 6 at the destination, 1 day back.');
    r = await call('update_brief', {
      trip_id,
      answers: [
        { field: 'travel.transit_countries', value: ['DE', 'AT'] },
        { field: 'road.drivers', value: 2 },
      ],
    });
    r = await call('update_brief', {
      trip_id,
      answers: [
        {
          field: 'ski.equipment',
          value: [{ value: 'ski' }, { value: 'ski' }, { value: 'snowboard' }, { value: 'snowboard' }],
        },
        {
          field: 'ski.level',
          value: [{ value: 'red' }, { value: 'red' }, { value: 'red' }, { value: 'blue' }],
        },
        { field: 'ski.pass', value: 'Dolomiti Superski' },
      ],
    });
    r = await call('update_brief', {
      trip_id,
      answers: [
        { field: 'party.special_needs', value: true },
        { field: 'constraints.diet', value: [{ who: 'Kasia', diet: 'celiac' }] },
      ],
    });
    expect(r.data.stage).toBe('ready');

    const brief = await call('show_brief', { trip_id });
    expect(brief.data.traps).toContainEqual(expect.objectContaining({ rule_id: 'at-vignette' }));
    expect(brief.data.modules).toEqual(expect.arrayContaining(['food', 'phrases', 'route']));

    // Inspirations → places
    const insp = await call('add_inspiration', {
      trip_id,
      url: 'https://www.tiktok.com/@skiguide/video/7300000000000000001',
    });
    expect(insp.text).toContain('Grazianihütte');
    const inspiration = insp.data.inspiration as { id: string; thumbnail_url: string };
    expect(inspiration.thumbnail_url).toBe(`https://trip-planner.test/m/${inspiration.id}.jpg`);
    expect(srv.blobs.items.has(`media/${inspiration.id}.jpg`)).toBe(true);
    const proposed = await call('propose_places', {
      trip_id,
      inspiration_id: inspiration.id,
      candidates: [{ name: 'Grazianihütte' }, { name: 'Nonexistent Hut' }],
    });
    expect(proposed.data.not_found).toEqual(['Nonexistent Hut']);
    const placeId = (proposed.data.places as { id: string }[])[0]!.id;
    await call('confirm_places', { trip_id, place_ids: [placeId] });

    // Planning
    expect((await call('list_places', { trip_id })).text).toContain('Grazianihütte');
    const ctx = await call('get_planning_context', { trip_id });
    expect(ctx.isError).toBe(false);
    expect(ctx.text).toContain('Day schema (Day)');
    expect((ctx.data.days as unknown[]).length).toBe(8);
    // Schemas also in structuredContent: some hosts give the model only that.
    expect(ctx.data.day_schema).toMatchObject({ type: 'object' });
    expect((ctx.data.modules as { schema?: unknown }[]).every((m) => m.schema)).toBe(true);

    const invalid = structuredClone(fx.days);
    invalid[1]!.variants[0]!.items[0]!.chips = [{ label: 'X', kind: 'green' as 'blue' }];
    const rejected = await call('save_itinerary', { trip_id, days: invalid, sources: fx.sources });
    expect(rejected.isError).toBe(true);
    expect(rejected.text).toContain('days[1].variants[0].items[0].chips[0].kind');

    const days = structuredClone(fx.days);
    days[2]!.variants[0]!.items[0]!.place_id = placeId;
    const saved = await call('save_itinerary', {
      trip_id,
      days,
      sources: fx.sources,
      meta: { subtitle: fx.meta.subtitle },
      theme: fx.theme,
    });
    expect(saved.isError).toBe(false);
    // The whole document goes only to the widget: it would flood the model's context.
    expect(saved.data.doc).toBeUndefined();
    expect((saved.meta.doc as { days: unknown[] }).days).toHaveLength(days.length);
    for (const id of ['jedzenie', 'zwroty', 'na-miejscu', 'droga', 'przed-wyjazdem']) {
      const res = await call('save_module', {
        trip_id,
        module: mod(id),
        ...(id === 'jedzenie' ? { tab: { eyebrow: 'Bez glutenu', title: 'Jedzenie na stoku' } } : {}),
      });
      expect(res.isError, res.text).toBe(false);
    }

    // The form follows the plan being written: no preview before preview_app.
    const writing = await call('trip_progress', { trip_id });
    expect(writing.data).toMatchObject({ stage: 'generated', days: days.length, previewed_at: null });
    expect(writing.meta.doc).toBeUndefined();

    const changed = structuredClone(days[3]!);
    changed.title = 'Inna strona doliny – zmiana';
    expect((await call('update_day', { trip_id, date: changed.date, day: changed })).isError).toBe(false);
    const preview = await call('preview_app', { trip_id });
    expect(preview.isError, preview.text).toBe(false);
    expect(preview.data.preview_url).toMatch(/^https:\/\/trip-planner\.test\/t\/preview-[a-z2-9]{10}\?a=1$/);
    expect(preview.data.doc).toBeUndefined();
    expect(preview.meta.doc).toMatchObject({ meta: { title: 'Kronplatz 2027' } });
    // …and shows the preview in the same window once preview_app ran.
    const previewed = await call('trip_progress', { trip_id });
    expect(previewed.data.previewed_at).toEqual(expect.any(String));
    expect(previewed.data.missing_modules).toEqual([]);
    expect(previewed.data.published).toBeNull();
    expect(previewed.meta.doc).toMatchObject({ meta: { title: 'Kronplatz 2027' } });

    const pub = await call('publish_app', { trip_id });
    expect(pub.isError, pub.text).toBe(false);
    const url = pub.data.url as string;
    expect((await call('trip_progress', { trip_id })).data.published).toMatchObject({ url, version: 1 });
    expect(url).toMatch(/^https:\/\/trip-planner\.test\/t\/kronplatz-2027-[a-z2-9]{10}$/);
    const slug = url.split('/').pop()!;
    const stored = TripDocument.parse(
      JSON.parse(new TextDecoder().decode(srv.blobs.items.get(keys.current(slug))!.body)),
    );
    expect(stored.places.map((p) => p.id)).toEqual([placeId]);
    expect(stored.days[3]!.title).toBe('Inna strona doliny – zmiana');
    expect(stored.places[0]!.inspirations[0]!.thumbnail_url).toContain('/m/');
    expect(stored.tabs.find((t) => t.modules.includes('jedzenie'))!.eyebrow).toBe('Bez glutenu');
    const checklist = stored.modules.find((m) => m.type === 'checklist')!;
    expect(
      checklist.type === 'checklist' && checklist.items.some((i) => i.rule_id === 'at-brenner-toll'),
    ).toBe(true);
    expect(srv.blobs.items.get(keys.og(slug))?.contentType).toBe('image/png');

    // Same link for the next version
    const again = await call('publish_app', { trip_id });
    expect(again.data).toMatchObject({ url, version: 2 });
    // The same trip as data for another agent: published, with the link and version.
    const exported = await call('export_plan', { trip_id });
    expect(exported.isError, exported.text).toBe(false);
    expect(exported.data).toMatchObject({ status: 'published', version: 2, url, plan_version: 1 });
    const list = await call('list_trips');
    expect(list.text).toContain(url);
    expect((await call('get_next_questions', { trip_id })).data.stage).toBe('generated');
    const { tools } = await client.listTools();
    expect([...used].sort()).toEqual(tools.map((t) => t.name).sort());
  }, 60_000);
});

describe('only the month is known (Maldives, July)', () => {
  test('days are proposed at start, the model is told, R2 is never asked', async () => {
    const { client, call } = await connect(srv.url);
    const start = await call('start_trip', {
      description: 'A beach holiday in the Maldives, 2 people in July.',
      known: [
        { field: 'destination', value: { name: 'Maldives', countries: ['MV'] } },
        { field: 'dates', value: { month: '2027-07', flexible: true } },
        { field: 'party', value: { adults: 2 } },
      ],
    });
    expect(start.text).toContain(`I assumed ${formatDateRange('2027-07-03', '2027-07-10')}`);
    expect(start.data.assumed_dates).toMatchObject({ start: '2027-07-03', end: '2027-07-10' });
    expect(start.data.next_step).toContain('Mention the dates I assumed');
    expect(start.data.next_step).toContain('Trip Planner form');
    expect((start.data.questions as { id: string }[]).map((q) => q.id)).not.toContain('R2');
    const trip_id = start.data.trip_id as string;
    const r = await call('update_brief', { trip_id, answers: [{ field: 'dates', dont_know: true }] });
    expect(r.data.skipped).toEqual([]);
    expect((r.data.questions as { id: string }[]).map((q) => q.id)).not.toContain('R2');
    await client.close();
  });

  test('the prompt starts the guided flow', async () => {
    const { client } = await connect(srv.url);
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toContain('plan_trip');
    const p = await client.getPrompt({ name: 'plan_trip', arguments: { description: 'Maldives in July' } });
    expect(JSON.stringify(p.messages)).toContain('Plan with Trip Planner: Maldives in July');
    await client.close();
  });
});

describe('"Plan with Trip Planner" → the form does the interview', () => {
  test('an empty start asks where, when, who, what – in that order', async () => {
    const { client, call } = await connect(srv.url);
    const start = await call('start_trip', { description: 'Plan with Trip Planner' });
    expect((start.data.questions as { id: string }[]).map((q) => q.id)).toEqual(['R1', 'R2', 'R3', 'R6']);
    expect(start.data.next_step).toContain('Do not ask the questions in text');
    // Hosts without widgets (Claude Code) get the questions to ask in chat instead.
    expect(start.data.next_step).toContain('cannot show widgets');
    // The form saves the destination by name; the server finds the country itself.
    const r = await call('update_brief', {
      trip_id: start.data.trip_id,
      answers: [
        { field: 'destination', value: { name: 'Punta Cana' } },
        { field: 'dates', dont_know: true },
        { field: 'party', value: { adults: 2 } },
        { field: 'trip_types', value: ['beach'] },
      ],
    });
    expect(r.isError).toBe(false);
    const brief = await call('show_brief', { trip_id: start.data.trip_id });
    expect(brief.data.fields).toMatchObject({
      destination: { value: { name: 'Punta Cana', countries: ['DO'], lat: 18.74 } },
    });
    await client.close();
  });
});
