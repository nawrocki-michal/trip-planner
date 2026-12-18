import { z } from 'zod';

const Env = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(8787),
    HOST: z.string().default('127.0.0.1'),
    /** Public URL of the MCP endpoint, exactly as entered in Claude (the OAuth `resource`). */
    MCP_URL: z.url().default('http://localhost:8787/mcp'),
    /** Where published trip apps live (Cloudflare Pages in production). */
    APP_ORIGIN: z.url().default('http://localhost:5173'),
    /** Extra Host header values to accept (e.g. a tunnel domain). Comma separated. */
    ALLOWED_HOSTS: z.string().default(''),

    DATABASE_URL: z.string().optional(),
    SUPABASE_URL: z.url().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
    STORAGE_BUCKET: z.string().default('trips'),
    BLOB_DIR: z.string().default('.data/blobs'),

    /** oauth: tokens from the authorization server (WorkOS AuthKit). dev: one static token, local only. */
    AUTH_MODE: z.enum(['oauth', 'dev']).default('oauth'),
    AUTH_ISSUER: z.url().optional(),
    AUTH_JWKS_URL: z.url().optional(),
    /** Expected `aud` of access tokens. Defaults to MCP_URL (RFC 8707 resource). */
    AUTH_AUDIENCE: z.string().optional(),
    DEV_TOKEN: z.string().min(16).optional(),
    /** Allows AUTH_MODE=dev on a non-local MCP_URL (e.g. a private tunnel). Never in production. */
    ALLOW_DEV_AUTH: z.enum(['0', '1']).default('0'),

    GEOCODER: z.enum(['google', 'nominatim']).default('nominatim'),
    GOOGLE_PLACES_API_KEY: z.string().optional(),
    /** Geocoding calls allowed per trip (cache hits are free). */
    GEOCODE_LIMIT_PER_TRIP: z.coerce.number().int().default(60),
    NOMINATIM_URL: z.url().default('https://nominatim.openstreetmap.org'),
    CONTACT_EMAIL: z.string().default('contact@example.com'),
  })
  .superRefine((e, ctx) => {
    if (e.AUTH_MODE === 'oauth' && !(e.AUTH_ISSUER && e.AUTH_JWKS_URL))
      ctx.addIssue({ code: 'custom', message: 'AUTH_MODE=oauth requires AUTH_ISSUER and AUTH_JWKS_URL' });
    if (e.AUTH_MODE === 'dev') {
      const host = new URL(e.MCP_URL).hostname;
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(host) || host.endsWith('.localhost');
      if (e.NODE_ENV === 'production')
        ctx.addIssue({ code: 'custom', message: 'AUTH_MODE=dev is not allowed in production' });
      if (!e.DEV_TOKEN)
        ctx.addIssue({ code: 'custom', message: 'AUTH_MODE=dev requires DEV_TOKEN (min. 16 characters)' });
      if (!local && e.ALLOW_DEV_AUTH !== '1')
        ctx.addIssue({
          code: 'custom',
          message: `AUTH_MODE=dev only on a local MCP_URL (got ${host}); set ALLOW_DEV_AUTH=1 to override`,
        });
    }
    if (e.GEOCODER === 'google' && !e.GOOGLE_PLACES_API_KEY)
      ctx.addIssue({ code: 'custom', message: 'GEOCODER=google requires GOOGLE_PLACES_API_KEY' });
  });

export type Config = z.infer<typeof Env>;

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  // `KEY=` in .env (as in .env.example) means "not set", not an empty value.
  const set = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const r = Env.safeParse(set);
  if (!r.success)
    throw new Error(
      `Invalid configuration:\n${r.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`).join('\n')}`,
    );
  return r.data;
}
