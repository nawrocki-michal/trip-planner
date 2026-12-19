import { Id } from '@trip-planner/schema';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { connect, FakeGeocoder, startServer } from './helpers.ts';

let srv: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  srv = await startServer({
    geocoder: new FakeGeocoder({
      東京タワー: { name: '東京タワー', lat: 35.6586, lng: 139.7454, category: 'sight' },
      スカイツリー: { name: 'スカイツリー', lat: 35.7101, lng: 139.8107, category: 'sight' },
    }),
  });
});
afterAll(() => srv.close());

test('place ids stay valid for names without Latin letters', async () => {
  const { call } = await connect(srv.url);
  const trip_id = (await call('start_trip', { description: 'Tokio' })).data.trip_id as string;
  const r = await call('propose_places', {
    trip_id,
    candidates: [{ name: '東京タワー' }, { name: 'スカイツリー' }],
  });
  const ids = (r.data.places as { id: string }[]).map((p) => p.id);
  expect(ids).toEqual(['place', 'place-2']);
  for (const id of ids) expect(Id.safeParse(id).success).toBe(true);
});

test('inspiration links are normalised to https or refused', async () => {
  const { call } = await connect(srv.url);
  const trip_id = (await call('start_trip', { description: 'x' })).data.trip_id as string;
  const ok = await call('add_inspiration', { trip_id, url: 'http://www.instagram.com/p/abc/' });
  expect((ok.data.inspiration as { url: string }).url).toBe('https://www.instagram.com/p/abc/');
  const bad = await call('add_inspiration', { trip_id, url: 'https://10.0.0.1/admin' });
  expect(bad.isError).toBe(true);
});

test('a failed lookup is reported as a retry, not as a place that was not found', async () => {
  const broken = await startServer({
    geocoder: {
      provider: 'broken',
      search: async () => {
        throw new Error('write CONNECTION_ENDED localhost:5432');
      },
    },
  });
  try {
    const { call } = await connect(broken.url);
    const trip_id = (await call('start_trip', { description: 'Lizbona' })).data.trip_id as string;
    const r = await call('propose_places', { trip_id, candidates: [{ name: 'Time Out Market' }] });
    expect(r.data.not_found).toEqual([]);
    expect(r.data.lookup_failed).toEqual(['Time Out Market']);
    expect(r.text).toContain('Call propose_places again with exactly these candidates');
    expect(r.text).not.toContain('more precise name');
  } finally {
    await broken.close();
  }
});
