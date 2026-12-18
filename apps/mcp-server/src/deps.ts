import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { type BlobStore, SupabaseBlobStore } from '@trip-planner/publish';
import { FsBlobStore } from '@trip-planner/publish/node';
import type { Config } from './config.ts';
import { CachedGeocoder, type Geocoder, GooglePlacesGeocoder, NominatimGeocoder } from './geo/geocoder.ts';
import { MemoryRepo } from './store/memory.ts';
import { migrate, PostgresRepo } from './store/postgres.ts';
import type { Repo } from './store/types.ts';
import type { Deps } from './tools/common.ts';

const ROOT = resolve(import.meta.dirname, '../../..');

export async function createDeps(config: Config): Promise<Deps & { close: () => Promise<void> }> {
  let repo: Repo;
  let close = async () => {};
  if (config.DATABASE_URL) {
    const pg = PostgresRepo.connect(config.DATABASE_URL);
    const applied = await migrate(pg.sql);
    if (applied.length) console.log(`[db] applied migrations: ${applied.join(', ')}`);
    repo = pg;
    close = () => pg.end();
  } else {
    console.warn('[db] DATABASE_URL not set – using in-memory storage (data is lost on restart)');
    repo = new MemoryRepo();
  }

  const blobs: BlobStore =
    config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY
      ? new SupabaseBlobStore(config.SUPABASE_URL, config.STORAGE_BUCKET, config.SUPABASE_SERVICE_ROLE_KEY)
      : new FsBlobStore(resolve(ROOT, config.BLOB_DIR));

  const inner: Geocoder =
    config.GEOCODER === 'google'
      ? new GooglePlacesGeocoder(config.GOOGLE_PLACES_API_KEY!)
      : new NominatimGeocoder(config.NOMINATIM_URL, config.CONTACT_EMAIL);

  return {
    config,
    repo,
    blobs,
    geocoder: new CachedGeocoder(inner, repo),
    fetch: globalThis.fetch,
    now: () => new Date(),
    newId: () => randomUUID(),
    close,
  };
}
