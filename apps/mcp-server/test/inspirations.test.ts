import { afterAll, beforeAll, expect, test } from 'vitest';
import { connect, FakeGeocoder, startServer } from './helpers.ts';

/**
 * TikTok oEmbed as it behaves since December 2026: only the player, no title, author or
 * thumbnail, and 400 for share links. Share links redirect to the canonical video URL.
 */
const VIDEO = 'https://www.tiktok.com/@ginosorbillo/video/7402302381804784928';
let srv: Awaited<ReturnType<typeof startServer>>;
const fetched: string[] = [];

beforeAll(async () => {
  srv = await startServer({
    geocoder: new FakeGeocoder({
      'Gino e Toto Sorbillo': { name: 'Gino e Toto Sorbillo', lat: 40.8506, lng: 14.2559, category: 'food' },
    }),
    fetch: async (input, init) => {
      const u = new URL(String(input));
      fetched.push(u.hostname);
      if (u.hostname === 'www.tiktok.com' && u.pathname === '/oembed') {
        const target = u.searchParams.get('url') ?? '';
        if (!target.includes('/video/'))
          return Response.json({ message: 'Something went wrong' }, { status: 400 });
        return Response.json({
          version: '1.0',
          type: 'video',
          html: '<iframe></iframe>',
          provider_name: 'TikTok',
        });
      }
      if (u.hostname === 'vm.tiktok.com') {
        expect(init?.redirect).toBe('manual');
        const to: Record<string, string> = {
          '/ZMgood/': `${VIDEO}?_r=1&_t=share`,
          '/ZMevil/': 'https://evil.example/@x/video/1',
        };
        const location = to[u.pathname];
        return location
          ? new Response(null, { status: 301, headers: { location } })
          : new Response('nope', { status: 404 });
      }
      return new Response('nope', { status: 404 });
    },
  });
});
afterAll(() => srv.close());

test('a TikTok link without a description: author from the URL, then the description joins the same video', async () => {
  const { call } = await connect(srv.url);
  const trip_id = (await call('start_trip', { description: 'Naples in April' })).data.trip_id as string;

  const saved = await call('add_inspiration', { trip_id, url: VIDEO });
  expect(saved.isError).toBe(false);
  const insp = saved.data.inspiration as { id: string; author: string; caption: string; url: string };
  expect(insp).toMatchObject({ author: 'ginosorbillo', caption: '', url: VIDEO });
  expect(saved.text).toContain('TikTok does not share it');
  expect(saved.data.next_step).toContain(`inspiration_id: ${insp.id}`);
  expect(saved.text).toMatch(/NEXT STEP: Ask the user to paste/);

  const added = await call('add_inspiration', {
    trip_id,
    inspiration_id: insp.id,
    text: 'Pizza marinara at Gino e Toto Sorbillo, Via dei Tribunali',
  });
  expect(added.isError).toBe(false);
  expect(added.data.inspiration).toMatchObject({ id: insp.id, url: VIDEO, author: 'ginosorbillo' });
  expect(added.data.next_step).toContain(`propose_places with inspiration_id: ${insp.id}`);

  const places = await call('propose_places', {
    trip_id,
    inspiration_id: insp.id,
    candidates: [{ name: 'Gino e Toto Sorbillo' }],
  });
  expect(JSON.stringify(places.data.places)).toContain(insp.id);
  // Still one inspiration: the description did not create a second, link-less one.
  const again = await call('add_inspiration', { trip_id, text: 'Pompeii day trip' });
  expect(again.text).toContain('no. 2 in this trip');
});

test('an unknown inspiration_id is refused with a way out', async () => {
  const { call } = await connect(srv.url);
  const trip_id = (await call('start_trip', { description: 'x' })).data.trip_id as string;
  const r = await call('add_inspiration', {
    trip_id,
    inspiration_id: '00000000-0000-4000-8000-000000000000',
    text: 'x',
  });
  expect(r.isError).toBe(true);
  expect(r.text).toContain('Call add_inspiration with url and text');
});

test('share links are resolved to the canonical video, only within tiktok.com', async () => {
  const { call } = await connect(srv.url);
  const trip_id = (await call('start_trip', { description: 'x' })).data.trip_id as string;

  const good = await call('add_inspiration', { trip_id, url: 'https://vm.tiktok.com/ZMgood/' });
  expect(good.data.inspiration).toMatchObject({ url: VIDEO, author: 'ginosorbillo' });

  fetched.length = 0;
  const evil = await call('add_inspiration', { trip_id, url: 'https://vm.tiktok.com/ZMevil/' });
  expect(evil.data.inspiration).toMatchObject({ url: 'https://vm.tiktok.com/ZMevil/', author: null });
  expect(fetched).not.toContain('evil.example');

  const gone = await call('add_inspiration', { trip_id, url: 'https://vm.tiktok.com/ZMgone/' });
  expect(gone.isError).toBe(false);
  expect(gone.data.inspiration).toMatchObject({ url: 'https://vm.tiktok.com/ZMgone/', author: null });
});
