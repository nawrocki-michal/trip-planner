#!/usr/bin/env node
/** Publishes every fixture as a public example linked from the landing page: /t/{name}-przyklad */
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const fixtures = resolve(import.meta.dirname, '../../../fixtures');
for (const f of readdirSync(fixtures).filter((x) => x.endsWith('.trip.json'))) {
  const slug = `${f.replace('.trip.json', '')}-przyklad`;
  execFileSync(
    process.execPath,
    [resolve(import.meta.dirname, 'publish-fixture.ts'), resolve(fixtures, f), '--slug', slug],
    {
      stdio: 'inherit',
    },
  );
}
