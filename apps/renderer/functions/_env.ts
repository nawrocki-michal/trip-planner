import { type EdgeEnv, HttpBlobReader, SupabaseEventSink } from '@trip-planner/publish';

/** Cloudflare Pages bindings (wrangler.toml / dashboard). */
export interface Env {
  ASSETS: { fetch: (req: Request | string) => Promise<Response> };
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  STORAGE_BUCKET?: string;
  ANALYTICS_SECRET: string;
}

export function edgeEnv(env: Env, request: Request): EdgeEnv {
  // Salt for the cookieless visitor hash: without it nothing is served (fail loudly, not silently).
  if (!env.ANALYTICS_SECRET || env.ANALYTICS_SECRET.length < 16)
    throw new Error('ANALYTICS_SECRET must be set to at least 16 characters');
  return {
    blobs: new HttpBlobReader(
      `${env.SUPABASE_URL}/storage/v1/object/public/${env.STORAGE_BUCKET ?? 'trips'}`,
    ),
    shell: async () => (await env.ASSETS.fetch(new URL('/trip.html', request.url).toString())).text(),
    events: new SupabaseEventSink(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY),
    secret: env.ANALYTICS_SECRET,
  };
}
