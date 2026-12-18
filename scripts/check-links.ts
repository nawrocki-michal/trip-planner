/**
 * Checks that every source URL in fixtures and trap rules answers (not part of CI: external sites).
 *   node scripts/check-links.ts
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const urls = new Set<string>();
for (const f of readdirSync(join(root, 'fixtures')))
  for (const m of readFileSync(join(root, 'fixtures', f), 'utf8').matchAll(/"url":\s*"(https:[^"]+)"/g))
    urls.add(m[1]!);
for (const f of readdirSync(join(root, 'packages/onboarding/data/rules')))
  for (const m of readFileSync(join(root, 'packages/onboarding/data/rules', f), 'utf8').matchAll(
    /url: '(https:[^']+)'/g,
  ))
    urls.add(m[1]!);

let bad = 0;
await Promise.all(
  [...urls].map(async (u) => {
    try {
      const res = await fetch(u, {
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
        headers: { 'user-agent': 'Mozilla/5.0 (Trip Planner link check)' },
      });
      if (res.status >= 400 && res.status !== 403 && res.status !== 429) {
        bad++;
        console.log(`✗ ${res.status} ${u}`);
      }
    } catch (err) {
      bad++;
      console.log(`✗ ${(err as Error).message} ${u}`);
    }
  }),
);
console.log(`${urls.size - bad}/${urls.size} OK (403/429 = site blocks bots, counted as OK)`);
process.exit(bad ? 1 : 0);
