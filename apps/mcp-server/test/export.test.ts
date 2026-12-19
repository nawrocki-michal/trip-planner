import { createBrief } from '@trip-planner/onboarding';
import { type TripDocumentInput, TripPlan } from '@trip-planner/schema';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import malediwy from '../../../fixtures/malediwy-2027.trip.json' with { type: 'json' };
import { connect, startServer } from './helpers.ts';

let srv: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  srv = await startServer();
});
afterAll(() => srv.close());

const fx = structuredClone(malediwy) as unknown as TripDocumentInput & {
  modules: NonNullable<TripDocumentInput['modules']>;
};

describe('plan only (output: "plan"): from the interview to export_plan without an app', () => {
  test('full path over MCP', async () => {
    const { client, call } = await connect(srv.url);
    const calls: string[] = [];
    const step = async (name: string, args: Record<string, unknown>) => {
      calls.push(name);
      const r = await call(name, args);
      expect(r.isError, `${name}: ${r.text}`).toBe(false);
      expect(r.data.next_step, `${name} next_step`).toEqual(expect.any(String));
      return r;
    };

    const start = await step('start_trip', {
      description: 'Team offsite in the Maldives in July, 2 people – we only need the plan, no app.',
      output: 'plan',
      known: [
        { field: 'destination', value: { name: 'Maldives', countries: ['MV'] } },
        { field: 'dates', value: { start: fx.meta.dates.start, end: fx.meta.dates.end } },
        { field: 'party', value: { adults: 2 } },
        { field: 'trip_types', value: ['beach'] },
      ],
    });
    const trip_id = start.data.trip_id as string;
    expect(start.data.output).toBe('plan');

    // The user answers "not sure" to everything: the server assumes defaults.
    let r = start;
    for (let i = 0; i < 12 && (r.data.questions as unknown[]).length; i++) {
      const fields = (r.data.questions as { fields: string[] }[]).flatMap((q) => q.fields);
      r = await step('update_brief', {
        trip_id,
        answers: fields.map((field) => ({ field, dont_know: true })),
      });
    }
    expect(r.data.stage).toBe('ready');

    const ctx = await step('get_planning_context', { trip_id });
    expect(ctx.data.output).toBe('plan');
    expect(ctx.data.theme).toBeUndefined();
    expect(ctx.data.next_step).toContain('export_plan');

    let last = await step('save_itinerary', { trip_id, days: fx.days, sources: fx.sources });
    const toWrite = last.data.missing_modules as string[];
    expect(toWrite.length).toBeGreaterThan(0);
    for (const type of toWrite) {
      const mod = fx.modules.find((m) => m.type === type);
      expect(mod, `fixture has a ${type} module`).toBeDefined();
      last = await step('save_module', { trip_id, module: mod });
    }
    expect(last.data.missing_modules).toEqual([]);
    // The server builds the private preview itself once the plan is complete: the agent cannot skip it.
    const previewUrl = last.data.preview_url as string;
    expect(previewUrl).toEqual(expect.stringContaining('/t/preview-'));
    expect(last.data.next_step).toContain(
      `Before you reply to the user, call export_plan (trip_id: ${trip_id})`,
    );
    expect(last.data.next_step).toContain(previewUrl);

    const exp = await step('export_plan', { trip_id });
    const { next_step, ...plan } = exp.data;
    const parsed = TripPlan.parse(plan);
    expect(parsed).toMatchObject({
      plan_version: 1,
      trip_id,
      status: 'previewed',
      version: null,
      url: null,
      preview_url: previewUrl,
    });
    expect(parsed.days).toHaveLength(fx.days.length);
    expect(parsed.trip.destination).toEqual({ name: 'Maldives', countries: ['MV'] });
    // "Not sure" answers are assumptions the next agent must confirm.
    expect(parsed.assumptions.length).toBeGreaterThan(0);
    expect(parsed.assumptions.every((a) => a.status === 'assumed' || a.status === 'inferred')).toBe(true);
    expect(parsed.logistics.flights[0]!.price).toMatchObject({ amount: 3269, currency: 'PLN' });
    expect(parsed.next_actions.some((a) => a.requires_approval)).toBe(true);
    expect(next_step).toContain('requires_approval: true');
    expect(next_step).toContain(`Include the private app preview link (${previewUrl})`);
    expect(exp.text).toContain(`Private app preview (not published, not the link to share): ${previewUrl}`);
    // Hosts that pass the model only text (no structuredContent) still get the whole plan.
    const json = exp.text.slice(exp.text.indexOf('\n{"plan_version"') + 1);
    expect(TripPlan.parse(JSON.parse(json))).toEqual(parsed);
    expect(exp.text).toContain('require the user');

    // Data and a private app preview in one go; nothing is published. preview_app stays idempotent.
    const preview = await step('preview_app', { trip_id });
    expect(preview.data.preview_url).toBe(previewUrl);
    expect(preview.data.next_step).toContain('summary from export_plan');
    expect(preview.data.next_step).toContain('only when the user explicitly asks');
    expect(calls).not.toContain('publish_app');
    expect((await srv.repo.getTrip('dev-user', trip_id))!.published_version).toBe(0);

    // The tool advertises its output schema to MCP clients.
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'export_plan')!;
    expect(tool.outputSchema).toMatchObject({ type: 'object' });
    expect(tool.annotations).toMatchObject({
      readOnlyHint: true,
      idempotentHint: true,
      openWorldHint: false,
    });
    await client.close();
  }, 60_000);
});

describe('places before the plan', () => {
  test('must-see places go on the map before planning, unless none were found', async () => {
    const { client, call } = await connect(srv.url);
    const start = await call('start_trip', {
      description: 'Lisbon offsite, plan only.',
      output: 'plan',
      known: [
        { field: 'destination', value: { name: 'Lisbon', countries: ['PT'] } },
        { field: 'dates', value: { start: '2027-03-25', end: '2027-03-27' } },
        { field: 'party', value: { adults: 6 } },
        { field: 'trip_types', value: ['city'] },
        { field: 'must_see', value: ['Cristo Rei'] },
      ],
    });
    const trip_id = start.data.trip_id as string;
    let r = start;
    for (let i = 0; i < 12 && (r.data.questions as unknown[]).length; i++) {
      const fields = (r.data.questions as { fields: string[] }[]).flatMap((q) => q.fields);
      r = await call('update_brief', {
        trip_id,
        answers: fields.map((field) => ({ field, dont_know: true })),
      });
    }
    const gated = await call('get_planning_context', { trip_id });
    expect(gated.data.places_needed).toBe(true);
    expect(gated.data.next_step).toContain('propose_places');
    expect(gated.data.day_schema).toBeUndefined();

    const skipped = await call('get_planning_context', { trip_id, skip_places: true });
    expect(skipped.data.day_schema).toBeDefined();
    await client.close();
  });
});

describe('export_plan errors', () => {
  test("another user's trip is not found", async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    await srv.repo.ensureUser('someone-else');
    await srv.repo.createTrip({
      id,
      user_id: 'someone-else',
      title: 'Not yours',
      brief: createBrief({ id, tripId: id, now: new Date() }),
    });
    const { client, call } = await connect(srv.url);
    const r = await call('export_plan', { trip_id: id });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('not found');
    await client.close();
  });

  test('a trip without days says what to do next', async () => {
    const { client, call } = await connect(srv.url);
    const start = await call('start_trip', { description: 'Somewhere warm', output: 'plan' });
    const r = await call('export_plan', { trip_id: start.data.trip_id });
    expect(r.isError).toBe(true);
    expect(r.data.next_step).toContain('get_next_questions');
    await client.close();
  });
});
