import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { connect, FakeGeocoder, startServer } from '../../../mcp-server/test/helpers.ts';

/**
 * Real tool results from the MCP server, rendered by the built widgets inside a minimal
 * MCP Apps host (test/host). Checks what the user sees and what the widget sends back.
 */
const html = (name: string) => readFile(new URL(`../../dist/${name}.html`, import.meta.url), 'utf8');

async function mount(
  page: Page,
  name: string,
  result: unknown,
  input: Record<string, unknown> = {},
  calls = {},
) {
  await page.goto('http://localhost:5190/');
  await page.evaluate(([h, i, r, c]) => window.mountWidget(h as string, i as never, r, c as never), [
    await html(name),
    input,
    result,
    calls,
  ] as const);
  return page.frameLocator('#w');
}

let srv: Awaited<ReturnType<typeof startServer>>;
let call: Awaited<ReturnType<typeof connect>>['call'];
let client: Awaited<ReturnType<typeof connect>>['client'];
test.beforeAll(async () => {
  srv = await startServer({
    geocoder: new FakeGeocoder({
      'Pastéis de Belém': {
        name: 'Pastéis de Belém',
        lat: 38.6975,
        lng: -9.2032,
        category: 'cafe',
        address: 'Belém, Lisbon',
      },
      Somewhere: {
        name: 'A totally different place',
        lat: 38.7,
        lng: -9.1,
        category: 'other',
        address: 'Lisbon',
      },
    }),
  });
  ({ call, client } = await connect(srv.url));
});
test.afterAll(async () => {
  await client.close();
  await srv.close();
});

const raw = async (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args });

test('questions widget: rounds follow each other in the form, no chat messages until “Generate plan”', async ({
  page,
}) => {
  const start = await raw('start_trip', { description: 'Plan with Trip Planner' });
  const trip_id = (start.structuredContent as { trip_id: string }).trip_id;
  // The widget calls the real server: answers are saved and the next round comes back.
  const round2 = await raw('update_brief', {
    trip_id,
    answers: [
      { field: 'destination', value: { name: 'Lisbon' } },
      { field: 'dates', value: { start: '2027-05-06', end: '2027-05-09' } },
      { field: 'party', value: { adults: 2 } },
      { field: 'trip_types', value: ['city'] },
    ],
  });
  const frame = await mount(page, 'questions', start, {}, { update_brief: round2 });
  await expect(frame.locator('[data-q]').first()).toHaveAttribute('data-q', 'R1');
  await frame.locator('[data-q="R1"] input[type="text"]').fill('Lisbon');
  const dates = frame.locator('[data-q="R2"]');
  await dates.locator('input[type="date"]').nth(0).fill('2027-05-06');
  await dates.locator('input[type="date"]').nth(1).fill('2027-05-09');
  await frame.locator('[data-q="R6"] .opt', { hasText: 'city break' }).click();
  await page.screenshot({ path: test.info().outputPath('questions.png'), fullPage: true });
  await frame.getByRole('button', { name: 'Save answers' }).click();
  // Next round in the same form; the model is told quietly, nothing goes to the composer.
  await expect(frame.locator('[data-q="R4"]')).toBeVisible();
  const log = await page.evaluate(() => window.hostLog);
  expect(log.filter((l) => l.type === 'message')).toHaveLength(0);
  expect(log.filter((l) => l.type === 'context')).toHaveLength(1);
  const saved = log.find((l) => (l.params as { name?: string }).name === 'update_brief');
  expect(saved!.params).toMatchObject({
    name: 'update_brief',
    arguments: {
      trip_id,
      answers: expect.arrayContaining([
        { field: 'destination', value: { name: 'Lisbon' } },
        { field: 'dates', value: { start: '2027-05-06', end: '2027-05-09', flexible: false } },
      ]),
    },
  });
});

test('questions widget: a ready brief ends with one “Generate plan” message', async ({ page }) => {
  const ready = {
    content: [{ type: 'text', text: 'Brief gotowy' }],
    structuredContent: { trip_id: 'abc', stage: 'ready', completeness: 90, questions: [] },
  };
  const frame = await mount(page, 'questions', ready);
  await frame.getByRole('button', { name: 'Generate plan' }).click();
  // Claude is told quietly first (it then acts on any reply), then the message goes to the chat,
  // and the same window starts following the plan being written.
  await expect
    .poll(() => page.evaluate(() => window.hostLog.map((l) => l.type)))
    .toEqual(expect.arrayContaining(['context', 'message', 'call']));
  const log = await page.evaluate(() => window.hostLog);
  expect(log.filter((l) => l.type === 'message')).toHaveLength(1);
  expect(JSON.stringify(log.find((l) => l.type === 'message')!.params)).toContain('trip_id: abc');
  expect(log.find((l) => l.type === 'call')!.params).toMatchObject({ name: 'trip_progress' });
  await expect(frame.getByText('Claude is preparing your plan')).toBeVisible();
});

test('questions widget: a reopened conversation resumes where the trip stands', async ({ page }) => {
  await page.exposeFunction('callServer', (name: string, args: Record<string, unknown>) =>
    client.callTool({ name, arguments: args }),
  );
  const start = await raw('start_trip', { description: 'Plan with Trip Planner' });
  const trip_id = (start.structuredContent as { trip_id: string }).trip_id;
  await call('update_brief', {
    trip_id,
    answers: [
      { field: 'destination', value: { name: 'Lisbon', countries: ['PT'] } },
      { field: 'dates', value: { start: '2027-05-06', end: '2027-05-09' } },
      { field: 'party', value: { adults: 2 } },
      { field: 'trip_types', value: ['city'] },
    ],
  });
  // The host replays the first round (start_trip) – the form must not ask it again.
  const frame = await mount(page, 'questions', start);
  await expect(frame.locator('[data-q="R4"]')).toBeVisible();
  await expect(frame.locator('[data-q="R1"]')).toHaveCount(0);
});

test('brief card: statuses, traps and "Generate plan"', async ({ page }) => {
  const s = await call('start_trip', {
    description: 'Londyn',
    known: [
      { field: 'destination', value: { name: 'Londyn', countries: ['GB'] } },
      { field: 'dates', value: { start: '2027-03-05', end: '2027-03-08' } },
      { field: 'party', value: { adults: 2 } },
    ],
  });
  const brief = await raw('show_brief', { trip_id: s.data.trip_id as string });
  const frame = await mount(page, 'brief_card', brief);
  await expect(frame.locator('.bline').first()).toContainText('Destination');
  await expect(frame.getByText('UK Electronic Travel Authorisation (ETA)')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('brief_card.png'), fullPage: true });
  await frame.locator('.bline .linkbtn').first().click();
  await expect
    .poll(() => page.evaluate(() => window.hostLog.at(-1)?.params))
    .toMatchObject({
      content: [{ type: 'text', text: 'I want to change: Destination' }],
    });
});

test('places review: unticking a wrong match, saving calls confirm_places', async ({ page }) => {
  const s = await call('start_trip', {
    description: 'Lisbon',
    known: [{ field: 'destination', value: { name: 'Lisbon', countries: ['PT'], lat: 38.72, lng: -9.14 } }],
  });
  const trip_id = s.data.trip_id as string;
  const proposed = await raw('propose_places', {
    trip_id,
    candidates: [{ name: 'Pastéis de Belém' }, { name: 'Somewhere' }],
  });
  const frame = await mount(page, 'places_review', proposed);
  const boxes = frame.locator('.pick input');
  await expect(boxes).toHaveCount(2);
  await expect(boxes.nth(0)).toBeChecked();
  await expect(boxes.nth(1)).not.toBeChecked(); // low confidence match
  await frame.getByRole('button', { name: 'Save selection' }).click();
  await expect
    .poll(() => page.evaluate(() => window.hostLog.find((l) => l.type === 'call')?.params))
    .toMatchObject({
      name: 'confirm_places',
      arguments: { trip_id, place_ids: ['pasteis-de-belem'], rejected: ['somewhere'] },
    });
});

const fixture = async (name: string) =>
  JSON.parse(await readFile(new URL(`../../../../fixtures/${name}.trip.json`, import.meta.url), 'utf8'));

/**
 * The whole flow in ONE window, against the real server: the form interview, “Generate plan”
 * whose message never reaches the chat (as in claude.ai), Claude writing the plan, the
 * preview and “Publish” – all inside the form. No second widget, no other chat message.
 */
test('one window from “Plan with Trip Planner” to the published link', async ({ page }) => {
  test.setTimeout(120_000);
  await page.exposeFunction('callServer', (name: string, args: Record<string, unknown>) =>
    client.callTool({ name, arguments: args }),
  );
  await page.addInitScript(() => {
    window.messageMode = 'drop';
  });
  const start = await raw('start_trip', { description: 'Plan with Trip Planner' });
  const trip_id = (start.structuredContent as { trip_id: string }).trip_id;
  const frame = await mount(page, 'questions', start);

  // Round 1: where, when, who, what.
  await frame.locator('[data-q="R1"] input[type="text"]').fill('Lisbon');
  await frame.locator('[data-q="R2"] input[type="date"]').nth(0).fill('2027-05-06');
  await frame.locator('[data-q="R2"] input[type="date"]').nth(1).fill('2027-05-09');
  await frame.locator('[data-q="R6"] .opt', { hasText: 'city break' }).click();
  await frame.getByRole('button', { name: 'Save answers' }).click();
  // Every next round left empty ("not sure") – it must never loop and must end with "Generate plan".
  for (let round = 0; round < 12; round++) {
    const generate = frame.getByRole('button', { name: 'Generate plan' });
    const save = frame.getByRole('button', { name: 'Save answers' });
    await expect(generate.or(save)).toBeVisible();
    if (await generate.isVisible()) break;
    // Nothing filled in = "not sure": the round must still move on.
    await save.click();
    // The next round (save enabled again) or the end of the interview (“Generate plan”).
    await expect
      .poll(
        async () => (await generate.isVisible()) || ((await save.isVisible()) && (await save.isEnabled())),
      )
      .toBe(true);
  }
  await page.screenshot({ path: test.info().outputPath('1-ready.png'), fullPage: true });
  await frame.getByRole('button', { name: 'Generate plan' }).click();
  await expect(frame.getByText('Claude is preparing your plan')).toBeVisible();
  // claude.ai may only put the message into the chat box: say at once how to send it.
  await expect(frame.getByText(/press Enter in the chat box/)).toBeVisible();

  // Claude (the model) writes the plan – the form follows it in the same window.
  const ctx = await call('get_planning_context', { trip_id });
  expect(ctx.isError, ctx.text).toBe(false);
  const lizbona = await fixture('lizbona-2027');
  // This trip has no places from TikTok: drop the fixture's links to them.
  for (const d of lizbona.days)
    for (const v of d.variants) for (const it of v.items) delete (it as { place_id?: string }).place_id;
  const saved = await call('save_itinerary', { trip_id, days: lizbona.days, sources: lizbona.sources });
  expect(saved.isError, saved.text).toBe(false);
  await expect(frame.locator('.pstep.done', { hasText: 'Day plan' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('2-progress.png'), fullPage: true });
  const pool = [...lizbona.modules, ...(await fixture('malediwy-2027')).modules];
  for (const type of saved.data.missing_modules as string[]) {
    const mod = pool.find((m: { type: string }) => m.type === type);
    const r = await call('save_module', { trip_id, module: mod, sources: lizbona.sources });
    expect(r.isError, `${type}: ${r.text}`).toBe(false);
  }
  const preview = await call('preview_app', { trip_id });
  expect(preview.isError, preview.text).toBe(false);

  await expect(frame.locator('h1')).toHaveText('Lisbon 2027', { timeout: 15_000 });
  // Notes for Claude never reach the user.
  await expect(frame.getByText(/save_module|NEXT STEP|next_step|turns on module/)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('3-preview.png'), fullPage: true });
  await frame.getByRole('button', { name: 'Publish' }).click();
  await expect(frame.getByRole('button', { name: 'Copy message' })).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('4-published.png'), fullPage: true });

  // Exactly one chat message in the whole flow (the “Generate plan” click), the rest is quiet.
  const log = await page.evaluate(() => window.hostLog);
  expect(log.filter((l) => l.type === 'message')).toHaveLength(1);
  expect(JSON.stringify(log.find((l) => l.type === 'message')!.params)).toContain(trip_id);
  const published = await call('trip_progress', { trip_id });
  expect(published.data.published).toMatchObject({ version: 1 });
});
