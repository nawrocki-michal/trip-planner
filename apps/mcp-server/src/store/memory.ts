import {
  type Inspiration,
  NotFoundError,
  type PlaceStatus,
  type Repo,
  type StoredPlace,
  type Trip,
  type TripEventKind,
} from './types.ts';

/** In-memory repo for tests and quick local runs without Postgres. */
export class MemoryRepo implements Repo {
  private readonly users = new Map<string, string | undefined>();
  private readonly trips = new Map<string, Trip>();
  private readonly inspirations: Inspiration[] = [];
  private readonly places = new Map<string, StoredPlace>();
  private readonly locks = new Map<string, Promise<unknown>>();
  readonly versions = new Map<string, unknown>();
  readonly tripEvents: { trip_id: string; kind: TripEventKind; at: string }[] = [];
  private readonly cache = new Map<string, { result: unknown; at: number }>();

  async ensureUser(id: string, email?: string) {
    this.users.set(id, email);
  }

  async createTrip(t: Pick<Trip, 'id' | 'user_id' | 'title' | 'brief'>) {
    const now = new Date().toISOString();
    const trip: Trip = {
      ...t,
      draft: {},
      slug: null,
      published_version: 0,
      published_at: null,
      created_at: now,
      updated_at: now,
    };
    this.trips.set(t.id, trip);
    return structuredClone(trip);
  }

  async getTrip(userId: string, tripId: string) {
    const t = this.trips.get(tripId);
    return t && t.user_id === userId ? structuredClone(t) : null;
  }

  async listTrips(userId: string) {
    return [...this.trips.values()]
      .filter((t) => t.user_id === userId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map((t) => structuredClone(t));
  }

  private own(userId: string, tripId: string): Trip {
    const t = this.trips.get(tripId);
    if (!t || t.user_id !== userId) throw new NotFoundError(tripId);
    return t;
  }

  async updateTrip(userId: string, tripId: string, patch: Partial<Pick<Trip, 'title' | 'brief' | 'draft'>>) {
    const t = this.own(userId, tripId);
    Object.assign(t, structuredClone(patch), { updated_at: new Date().toISOString() });
    return structuredClone(t);
  }

  async setPublished(userId: string, tripId: string, slug: string, version: number) {
    const t = this.own(userId, tripId);
    Object.assign(t, { slug, published_version: version, published_at: new Date().toISOString() });
    return structuredClone(t);
  }

  async addInspiration(i: Omit<Inspiration, 'created_at'>) {
    const row = { ...i, created_at: new Date().toISOString() };
    this.inspirations.push(row);
    return structuredClone(row);
  }

  async updateInspirationCaption(tripId: string, id: string, caption: string) {
    const row = this.inspirations.find((i) => i.trip_id === tripId && i.id === id);
    if (!row) return null;
    row.caption = caption;
    return structuredClone(row);
  }

  async listInspirations(tripId: string) {
    return this.inspirations.filter((i) => i.trip_id === tripId).map((i) => structuredClone(i));
  }

  async upsertPlaces(tripId: string, places: Omit<StoredPlace, 'trip_id'>[]) {
    for (const p of places) this.places.set(`${tripId}/${p.id}`, structuredClone({ ...p, trip_id: tripId }));
  }

  async setPlaceStatus(tripId: string, ids: string[], status: PlaceStatus) {
    let n = 0;
    for (const id of ids) {
      const p = this.places.get(`${tripId}/${id}`);
      if (p) {
        p.status = status;
        n++;
      }
    }
    return n;
  }

  async listPlaces(tripId: string, status?: PlaceStatus) {
    return [...this.places.values()]
      .filter((p) => p.trip_id === tripId && (!status || p.status === status))
      .map((p) => structuredClone(p));
  }

  async withTripLock<T>(tripId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(tripId) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    this.locks.set(
      tripId,
      run.catch(() => {}),
    );
    return run;
  }

  async saveVersion(tripId: string, version: number, doc: unknown) {
    this.versions.set(`${tripId}/${version}`, structuredClone(doc));
  }

  async logTripEvent(tripId: string, kind: TripEventKind, at: Date) {
    if (kind !== 'published' && this.tripEvents.some((e) => e.trip_id === tripId && e.kind === kind)) return;
    this.tripEvents.push({ trip_id: tripId, kind, at: at.toISOString() });
  }

  async cacheGet(provider: string, query: string, maxAgeDays: number) {
    const hit = this.cache.get(`${provider}/${query}`);
    return hit && Date.now() - hit.at < maxAgeDays * 864e5 ? structuredClone(hit.result) : null;
  }

  async cachePut(provider: string, query: string, result: unknown) {
    this.cache.set(`${provider}/${query}`, { result: structuredClone(result), at: Date.now() });
  }
}
