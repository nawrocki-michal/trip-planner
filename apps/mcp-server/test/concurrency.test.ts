import { afterAll, beforeAll, expect, test } from 'vitest';
import { connect, startServer } from './helpers.ts';

let srv: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  srv = await startServer();
});
afterAll(() => srv.close());

test('parallel tool calls on one trip do not overwrite each other', async () => {
  const { call } = await connect(srv.url);
  const start = await call('start_trip', { description: 'Rzym' });
  const trip_id = start.data.trip_id as string;
  const answers = [
    { field: 'destination', value: { name: 'Rzym', countries: ['IT'] } },
    { field: 'dates', value: { start: '2027-05-01', end: '2027-05-04' } },
    { field: 'party', value: { adults: 2 } },
    { field: 'trip_types', value: ['city'] },
    { field: 'travel.origin', value: 'Wrocław' },
    { field: 'travel.mode', value: 'plane' },
  ];
  await Promise.all(answers.map((a) => call('update_brief', { trip_id, answers: [a] })));
  const brief = await call('show_brief', { trip_id });
  const fields = brief.data.fields as Record<string, { status: string }>;
  for (const a of answers) expect(fields[a.field]?.status, a.field).toBe('confirmed');
});
