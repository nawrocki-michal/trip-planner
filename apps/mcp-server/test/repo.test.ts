import { randomUUID } from 'node:crypto';
import { createBrief } from '@trip-planner/onboarding';
import { afterAll, describe, expect, test } from 'vitest';
import { betaMetrics } from '../src/metrics.ts';
import { MemoryRepo } from '../src/store/memory.ts';
import { migrate, PostgresRepo } from '../src/store/postgres.ts';
import type { Repo } from '../src/store/types.ts';

const pgUrl = process.env.TEST_DATABASE_URL;
const pg = pgUrl ? PostgresRepo.connect(pgUrl) : null;
if (pg) {
  await pg.sql.unsafe('drop schema if exists public cascade; create schema public;');
  await migrate(pg.sql);
}
afterAll(async () => {
  await pg?.end();
});

const repos: [string, Repo][] = [
  ['memory', new MemoryRepo()],
  ...(pg ? ([['postgres', pg]] as [string, Repo][]) : []),
];

describe.each(repos)('%s repo', (_name, repo) => {
  const now = new Date('2026-10-24T10:00:00Z');

  test('trips are scoped to their owner', async () => {
    await repo.ensureUser('alice', 'a@example.com');
    await repo.ensureUser('bob');
    const id = randomUUID();
    await repo.createTrip({
      id,
      user_id: 'alice',
      title: 'Kronplatz',
      brief: createBrief({ id, tripId: id, now }),
    });
    expect((await repo.getTrip('alice', id))?.title).toBe('Kronplatz');
    expect(await repo.getTrip('bob', id)).toBeNull();
    await expect(repo.updateTrip('bob', id, { title: 'x' })).rejects.toThrow();
    const updated = await repo.updateTrip('alice', id, { draft: { days: [] } });
    expect(updated.draft).toEqual({ days: [] });
    expect(updated.title).toBe('Kronplatz');
    const pub = await repo.setPublished('alice', id, 'kronplatz-abcdefghjk', 2);
    expect(pub).toMatchObject({ slug: 'kronplatz-abcdefghjk', published_version: 2 });
    expect((await repo.listTrips('alice')).map((t) => t.id)).toContain(id);
    expect(await repo.listTrips('bob')).toEqual([]);
  });

  test('the trip lock serialises read-modify-write (no lost updates)', async () => {
    await repo.ensureUser('dave');
    const id = randomUUID();
    await repo.createTrip({ id, user_id: 'dave', title: '', brief: createBrief({ id, tripId: id, now }) });
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        repo.withTripLock(id, async () => {
          const t = (await repo.getTrip('dave', id))!;
          await new Promise((r) => setTimeout(r, 5));
          const sources = [
            ...(t.draft.sources ?? []),
            { id: `s${i}`, title: 'x', url: 'https://example.com' },
          ];
          await repo.updateTrip('dave', id, { draft: { ...t.draft, sources } });
        }),
      ),
    );
    expect((await repo.getTrip('dave', id))!.draft.sources).toHaveLength(10);
  });

  test('inspirations, places and the geocoding cache', async () => {
    await repo.ensureUser('carol');
    const id = randomUUID();
    await repo.createTrip({
      id,
      user_id: 'carol',
      title: 'Lisbon',
      brief: createBrief({ id, tripId: id, now }),
    });
    const insp = await repo.addInspiration({
      id: randomUUID(),
      trip_id: id,
      url: 'https://www.tiktok.com/@x/video/1',
      platform: 'tiktok',
      author: 'x',
      caption: 'Miradouro',
      thumbnail_url: null,
    });
    expect((await repo.listInspirations(id)).map((i) => i.id)).toEqual([insp.id]);
    expect((await repo.updateInspirationCaption(id, insp.id, 'Miradouro da Graça'))?.caption).toBe(
      'Miradouro da Graça',
    );
    expect((await repo.listInspirations(id))[0]!.caption).toBe('Miradouro da Graça');
    expect(await repo.updateInspirationCaption(randomUUID(), insp.id, 'x')).toBeNull();
    const place = {
      id: 'miradouro',
      status: 'proposed' as const,
      data: {
        id: 'miradouro',
        name: 'Miradouro',
        lat: 38.7,
        lng: -9.1,
        category: 'viewpoint' as const,
        provider_ids: {},
        inspirations: [],
        confidence: 0.9,
        query: 'Miradouro',
      },
    };
    await repo.upsertPlaces(id, [place]);
    expect(await repo.setPlaceStatus(id, ['miradouro', 'nope'], 'confirmed')).toBe(1);
    expect((await repo.listPlaces(id, 'confirmed')).map((p) => p.data.name)).toEqual(['Miradouro']);
    await repo.cachePut('test', 'q', { lat: 1 });
    expect(await repo.cacheGet('test', 'q', 30)).toEqual({ lat: 1 });
    expect(await repo.cacheGet('test', 'other', 30)).toBeNull();
  });
});

describe.skipIf(!pg)('beta metrics (postgres)', () => {
  test('funnel and recipients', async () => {
    const sql = pg!.sql;
    await sql`truncate trips, events, trip_events cascade`;
    await pg!.ensureUser('m');
    const now = new Date('2027-01-10T10:00:00Z');
    for (const [i, published] of [true, false].entries()) {
      const id = randomUUID();
      await pg!.createTrip({ id, user_id: 'm', title: `t${i}`, brief: createBrief({ id, tripId: id, now }) });
      await pg!.logTripEvent(id, 'started', now);
      await pg!.logTripEvent(id, 'core_done', new Date(now.getTime() + 4 * 60_000));
      await pg!.logTripEvent(id, 'core_done', new Date(now.getTime() + 9 * 60_000)); // ignored: once per trip
      if (published) {
        await pg!.setPublished('m', id, 'trip-metrics-1', 1);
        await pg!.logTripEvent(id, 'published', new Date(now.getTime() + 30 * 60_000));
      }
    }
    const ev = (visitor: string, author = false, kind = 'open') =>
      sql`insert into events (trip_slug, kind, author, visitor, day) values ('trip-metrics-1', ${kind}, ${author}, ${visitor}, '2027-01-10')`;
    await ev('a');
    await ev('a');
    await ev('b');
    await ev('me', true);
    await sql`insert into events (trip_slug, kind, author, visitor, day) values ('trip-metrics-1', 'open', false, 'a2', '2027-01-11')`;
    await ev('a', false, 'cta_click');
    const m = await betaMetrics(sql, '2027-01-01');
    expect(m).toMatchObject({
      trips_started: 2,
      trips_published: 1,
      publish_rate: 0.5,
      median_minutes_to_first_value: 4,
      median_minutes_to_publish: 30,
      avg_recipients_per_trip: 2,
      trips_with_2plus_recipients: 1,
      cta_clicks: 1,
    });
  });
});
