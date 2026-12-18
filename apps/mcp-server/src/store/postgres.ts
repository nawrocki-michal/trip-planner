import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import postgres from 'postgres';
import {
  type Inspiration,
  NotFoundError,
  type PlaceStatus,
  type Repo,
  type StoredPlace,
  type Trip,
  type TripEventKind,
} from './types.ts';

type Sql = postgres.Sql;

const MIGRATIONS = join(import.meta.dirname, '../../migrations');

/** Applies migrations/*.sql in order, once each. */
export async function migrate(sql: Sql): Promise<string[]> {
  await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  const done = new Set(
    (await sql<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name),
  );
  const applied: string[] = [];
  for (const file of (await readdir(MIGRATIONS)).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    const body = await readFile(join(MIGRATIONS, file), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into schema_migrations (name) values (${file})`;
    });
    applied.push(file);
  }
  return applied;
}

const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : (d as string | null));

function toTrip(r: Record<string, unknown>): Trip {
  return {
    id: r.id as string,
    user_id: r.user_id as string,
    title: r.title as string,
    brief: r.brief as Trip['brief'],
    draft: r.draft as Trip['draft'],
    slug: r.slug as string | null,
    published_version: r.published_version as number,
    published_at: iso(r.published_at),
    created_at: iso(r.created_at)!,
    updated_at: iso(r.updated_at)!,
  };
}

export class PostgresRepo implements Repo {
  readonly sql: Sql;
  /** Separate pool for advisory locks, so lock holders never wait for a slot taken by queries (or vice versa). */
  private readonly lockSql: Sql;
  constructor(sql: Sql, lockSql: Sql = sql) {
    this.sql = sql;
    this.lockSql = lockSql;
  }

  static connect(url: string): PostgresRepo {
    return new PostgresRepo(
      postgres(url, { max: 20, idle_timeout: 30, prepare: false }),
      postgres(url, { max: 10, idle_timeout: 30, prepare: false }),
    );
  }

  async end(): Promise<void> {
    await Promise.all([this.sql.end(), this.lockSql === this.sql ? null : this.lockSql.end()]);
  }

  async ensureUser(id: string, email?: string) {
    await this.sql`insert into users (id, email) values (${id}, ${email ?? null})
      on conflict (id) do update set email = coalesce(excluded.email, users.email)`;
  }

  async createTrip(t: Pick<Trip, 'id' | 'user_id' | 'title' | 'brief'>) {
    const [r] = await this.sql`insert into trips (id, user_id, title, brief)
      values (${t.id}, ${t.user_id}, ${t.title}, ${this.sql.json(t.brief as never)}) returning *`;
    return toTrip(r!);
  }

  async getTrip(userId: string, tripId: string) {
    const [r] = await this.sql`select * from trips where id = ${tripId} and user_id = ${userId}`;
    return r ? toTrip(r) : null;
  }

  async listTrips(userId: string) {
    const rows = await this
      .sql`select * from trips where user_id = ${userId} order by updated_at desc limit 100`;
    return rows.map(toTrip);
  }

  async updateTrip(userId: string, tripId: string, patch: Partial<Pick<Trip, 'title' | 'brief' | 'draft'>>) {
    const [r] = await this.sql`update trips set
        title = coalesce(${patch.title ?? null}, title),
        brief = coalesce(${patch.brief ? this.sql.json(patch.brief as never) : null}::jsonb, brief),
        draft = coalesce(${patch.draft ? this.sql.json(patch.draft as never) : null}::jsonb, draft),
        updated_at = now()
      where id = ${tripId} and user_id = ${userId} returning *`;
    if (!r) throw new NotFoundError(tripId);
    return toTrip(r);
  }

  async setPublished(userId: string, tripId: string, slug: string, version: number) {
    const [r] = await this.sql`update trips set slug = ${slug}, published_version = ${version},
        published_at = now(), updated_at = now()
      where id = ${tripId} and user_id = ${userId} returning *`;
    if (!r) throw new NotFoundError(tripId);
    return toTrip(r);
  }

  async addInspiration(i: Omit<Inspiration, 'created_at'>) {
    const [r] = await this
      .sql`insert into inspirations (id, trip_id, url, platform, author, caption, thumbnail_url)
      values (${i.id}, ${i.trip_id}, ${i.url}, ${i.platform}, ${i.author}, ${i.caption}, ${i.thumbnail_url}) returning *`;
    return { ...(r as unknown as Inspiration), created_at: iso(r!.created_at)! };
  }

  async updateInspirationCaption(tripId: string, id: string, caption: string) {
    const [r] = await this.sql`update inspirations set caption = ${caption}
      where trip_id = ${tripId} and id = ${id} returning *`;
    return r ? { ...(r as unknown as Inspiration), created_at: iso(r.created_at)! } : null;
  }

  async listInspirations(tripId: string) {
    const rows = await this.sql`select * from inspirations where trip_id = ${tripId} order by created_at`;
    return rows.map((r) => ({ ...(r as unknown as Inspiration), created_at: iso(r.created_at)! }));
  }

  async upsertPlaces(tripId: string, places: Omit<StoredPlace, 'trip_id'>[]) {
    for (const p of places)
      await this
        .sql`insert into places (trip_id, id, status, data) values (${tripId}, ${p.id}, ${p.status}, ${this.sql.json(p.data as never)})
        on conflict (trip_id, id) do update set status = excluded.status, data = excluded.data, updated_at = now()`;
  }

  async setPlaceStatus(tripId: string, ids: string[], status: PlaceStatus) {
    if (!ids.length) return 0;
    const r = await this
      .sql`update places set status = ${status}, updated_at = now() where trip_id = ${tripId} and id in ${this.sql(ids)}`;
    return r.count;
  }

  async listPlaces(tripId: string, status?: PlaceStatus) {
    const rows = status
      ? await this
          .sql`select * from places where trip_id = ${tripId} and status = ${status} order by updated_at`
      : await this.sql`select * from places where trip_id = ${tripId} order by updated_at`;
    return rows.map((r) => ({ id: r.id, trip_id: r.trip_id, status: r.status, data: r.data }) as StoredPlace);
  }

  /**
   * Session advisory lock on a reserved connection. Waiters poll with pg_try_advisory_lock
   * instead of blocking, so they never hold pool connections the lock holder needs.
   */
  async withTripLock<T>(tripId: string, fn: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const conn = await this.lockSql.reserve();
      let locked = false;
      try {
        const [row] = await conn<
          { ok: boolean }[]
        >`select pg_try_advisory_lock(hashtextextended(${tripId}, 0)) ok`;
        locked = row!.ok;
        if (locked) return await fn();
      } finally {
        if (locked) await conn`select pg_advisory_unlock(hashtextextended(${tripId}, 0))`;
        conn.release();
      }
      if (attempt > 400) throw new Error(`trip ${tripId} is busy`);
      await new Promise((r) => setTimeout(r, 20 + Math.random() * 30));
    }
  }

  async saveVersion(tripId: string, version: number, doc: unknown) {
    await this
      .sql`insert into trip_versions (trip_id, version, doc) values (${tripId}, ${version}, ${this.sql.json(doc as never)})
      on conflict (trip_id, version) do update set doc = excluded.doc, published_at = now()`;
  }

  async logTripEvent(tripId: string, kind: TripEventKind, at: Date) {
    await this.sql`insert into trip_events (trip_id, kind, at)
      select ${tripId}, ${kind}, ${at}
      where ${kind} = 'published' or not exists (select 1 from trip_events where trip_id = ${tripId} and kind = ${kind})`;
  }

  async cacheGet(provider: string, query: string, maxAgeDays: number) {
    const [r] = await this
      .sql`select result from geocode_cache where provider = ${provider} and query = ${query}
      and created_at > now() - make_interval(days => ${maxAgeDays})`;
    return r ? r.result : null;
  }

  async cachePut(provider: string, query: string, result: unknown) {
    await this
      .sql`insert into geocode_cache (provider, query, result) values (${provider}, ${query}, ${this.sql.json(result as never)})
      on conflict (provider, query) do update set result = excluded.result, created_at = now()`;
  }
}
