import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { loadConfig } from '../src/config.ts';

/** Anyone cloning the repo copies .env.example to .env: it must start the server as is. */
test('.env.example is a working local configuration', () => {
  const env = Object.fromEntries(
    readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8')
      .split('\n')
      .filter((l) => l.trim() && !l.startsWith('#'))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
  );
  const config = loadConfig(env);
  expect(config.AUTH_MODE).toBe('dev');
  expect(config.DATABASE_URL).toBeUndefined();
  expect(config.SUPABASE_URL).toBeUndefined();
});
