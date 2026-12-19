import { createSlug, publishTrip } from '@trip-planner/publish';
import type { TripDocument } from '@trip-planner/schema';
import type { Draft, Trip } from '../store/types.ts';
import type { ToolEnv } from './common.ts';

/**
 * Builds (or refreshes) the private preview of the trip app under the trip's preview slug and
 * returns its link. Nothing is published: the preview link is not the link to share.
 */
export async function buildPreview(
  env: ToolEnv,
  trip: Trip,
  draft: Draft,
  doc: TripDocument,
): Promise<{ ok: true; url: string; draft: Draft } | { ok: false; text: string }> {
  const slug = draft.preview_slug ?? createSlug('preview');
  const next: Draft = { ...draft, preview_slug: slug, previewed_at: env.now().toISOString() };
  const res = await publishTrip({ doc, store: env.blobs, slug, now: env.now() });
  if (!res.ok) return { ok: false, text: res.text };
  await env.repo.updateTrip(env.user.id, trip.id, { draft: next });
  return { ok: true, url: `${env.config.APP_ORIGIN.replace(/\/$/, '')}/t/${slug}?a=1`, draft: next };
}
