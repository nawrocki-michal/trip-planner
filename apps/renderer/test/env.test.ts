import { describe, expect, test } from 'vitest';
import { type Env, edgeEnv } from '../functions/_env.ts';

const base: Env = {
  ASSETS: { fetch: async () => new Response('') },
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'key',
  ANALYTICS_SECRET: '',
};
const req = new Request('https://x.dev/t/abcd');

describe('Cloudflare function env', () => {
  test('refuses to run without an analytics secret of at least 16 characters', () => {
    expect(() => edgeEnv(base, req)).toThrow(/ANALYTICS_SECRET/);
    expect(() => edgeEnv({ ...base, ANALYTICS_SECRET: 'too-short' }, req)).toThrow(/at least 16/);
    expect(edgeEnv({ ...base, ANALYTICS_SECRET: 'a-long-enough-secret' }, req).secret).toBe(
      'a-long-enough-secret',
    );
  });
});
