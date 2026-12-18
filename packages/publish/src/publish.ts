import { TripDocument, type ValidationProblem, validate } from '@trip-planner/schema';
import type { Bytes } from './blob.ts';
import { type BlobStore, keys } from './blob.ts';
import { metaFromDoc, type PublishedMeta } from './head.ts';
import { createSlug } from './slug.ts';

export interface TripImages {
  og: Bytes;
  icon192: Bytes;
  icon512: Bytes;
}

export interface PublishInput {
  doc: unknown;
  store: BlobStore;
  /** Existing slug = new version at the same address. */
  slug?: string;
  /** Version number allocated by the caller's database; otherwise previous meta + 1. */
  version?: number;
  now?: Date;
  renderImages?: (meta: PublishedMeta, doc: TripDocument) => Promise<TripImages>;
}

export type PublishResult =
  | { ok: true; slug: string; version: number; doc: TripDocument; meta: PublishedMeta }
  | { ok: false; problems: ValidationProblem[]; text: string };

export async function readMeta(store: BlobStore, slug: string): Promise<PublishedMeta | null> {
  const m = await store.get(keys.meta(slug));
  return m ? (JSON.parse(new TextDecoder().decode(m.body)) as PublishedMeta) : null;
}

export async function publishTrip(input: PublishInput): Promise<PublishResult> {
  const now = (input.now ?? new Date()).toISOString();
  const parsed = validate(TripDocument, input.doc);
  if (!parsed.ok) return parsed;
  const doc: TripDocument = { ...parsed.data, meta: { ...parsed.data.meta, updated_at: now } };

  const slug = input.slug ?? createSlug(doc.meta.title);
  const prev = input.slug && input.version === undefined ? await readMeta(input.store, slug) : null;
  const version = input.version ?? (prev?.version ?? 0) + 1;
  const meta = metaFromDoc(doc, slug, version, now);
  const json = JSON.stringify(doc);

  if (input.renderImages) {
    const img = await input.renderImages(meta, doc);
    await input.store.put(keys.og(slug), img.og, 'image/png');
    await input.store.put(keys.icon(slug, 192), img.icon192, 'image/png');
    await input.store.put(keys.icon(slug, 512), img.icon512, 'image/png');
  }
  await input.store.put(keys.current(slug), json, 'application/json');
  // meta.json last: the edge treats it as "published".
  await input.store.put(keys.meta(slug), JSON.stringify(meta), 'application/json');
  return { ok: true, slug, version, doc, meta };
}
