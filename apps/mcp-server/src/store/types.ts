import type { Brief, Day, Module, Place, Source, Tab, Theme, TripMeta } from '@trip-planner/schema';

export interface Trip {
  id: string;
  user_id: string;
  title: string;
  brief: Brief;
  draft: Draft;
  slug: string | null;
  published_version: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

/** The TripDocument under construction. Pieces are saved by separate tools. */
export interface Draft {
  meta?: Partial<TripMeta>;
  theme?: Theme;
  days?: Day[];
  modules?: Module[];
  sources?: Source[];
  /** Tab texts the model chose for the tab holding a module (e.g. eyebrow "Bez glutenu"). */
  tab_overrides?: Record<string, Partial<Pick<Tab, 'eyebrow' | 'title' | 'lead' | 'label'>>>;
  /** Unguessable slug used for previews (never counted, never indexed). */
  preview_slug?: string;
  /** Last preview_app call: the form widget shows the preview from then on. */
  previewed_at?: string;
}

export interface Inspiration {
  id: string;
  trip_id: string;
  url: string | null;
  platform: 'tiktok' | 'instagram' | 'youtube' | 'web' | 'manual';
  author: string | null;
  caption: string;
  thumbnail_url: string | null;
  created_at: string;
}

export type PlaceStatus = 'proposed' | 'confirmed' | 'rejected';

export interface StoredPlace {
  id: string;
  trip_id: string;
  status: PlaceStatus;
  /** Geocoding confidence 0–1 and which inspiration it came from. */
  data: Place & { confidence: number; inspiration_id?: string; query: string };
}

/** Persistence used by the MCP tools. Every trip access is scoped to its owner. */
export interface Repo {
  ensureUser(id: string, email?: string): Promise<void>;
  createTrip(trip: Pick<Trip, 'id' | 'user_id' | 'title' | 'brief'>): Promise<Trip>;
  getTrip(userId: string, tripId: string): Promise<Trip | null>;
  listTrips(userId: string): Promise<Trip[]>;
  updateTrip(
    userId: string,
    tripId: string,
    patch: Partial<Pick<Trip, 'title' | 'brief' | 'draft'>>,
  ): Promise<Trip>;
  setPublished(userId: string, tripId: string, slug: string, version: number): Promise<Trip>;

  addInspiration(i: Omit<Inspiration, 'created_at'>): Promise<Inspiration>;
  listInspirations(tripId: string): Promise<Inspiration[]>;
  /** Replaces the caption of an inspiration of this trip; null when there is no such inspiration. */
  updateInspirationCaption(tripId: string, id: string, caption: string): Promise<Inspiration | null>;
  upsertPlaces(tripId: string, places: Omit<StoredPlace, 'trip_id'>[]): Promise<void>;
  setPlaceStatus(tripId: string, ids: string[], status: PlaceStatus): Promise<number>;
  listPlaces(tripId: string, status?: PlaceStatus): Promise<StoredPlace[]>;

  /**
   * Runs `fn` while no other call holds the lock for this trip (parallel tool calls must not
   * overwrite each other's read-modify-write of the draft or brief). Works across server instances.
   */
  withTripLock<T>(tripId: string, fn: () => Promise<T>): Promise<T>;
  /** Private copy of every published version. */
  saveVersion(tripId: string, version: number, doc: unknown): Promise<void>;

  /** Funnel events (beta metrics). Each kind is recorded once per trip, except publishing. */
  logTripEvent(tripId: string, kind: TripEventKind, at: Date): Promise<void>;

  cacheGet(provider: string, query: string, maxAgeDays: number): Promise<unknown | null>;
  cachePut(provider: string, query: string, result: unknown): Promise<void>;
}

export type TripEventKind = 'started' | 'core_done' | 'details' | 'ready' | 'generated' | 'published';

export class NotFoundError extends Error {}
