#!/usr/bin/env node
/**
 * Internal CLI: publish a trip.json without the MCP server.
 *   pnpm publish:fixture fixtures/kronplatz-2027.trip.json [--slug kronplatz-2027-abc]
 * Storage: Supabase when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set, otherwise .data/blobs.
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { type BlobStore, publishTrip, SupabaseBlobStore } from '../src/index.ts';
import { FsBlobStore } from '../src/node.ts';
import { renderTripImages } from '../src/og.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { slug: { type: 'string' }, 'no-images': { type: 'boolean' } },
});
const file = positionals[0];
if (!file) {
  console.error('Usage: publish-fixture <trip.json> [--slug <slug>] [--no-images]');
  process.exit(2);
}

const root = resolve(import.meta.dirname, '../../..');
const store: BlobStore =
  process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? new SupabaseBlobStore(
        process.env.SUPABASE_URL,
        process.env.STORAGE_BUCKET ?? 'trips',
        process.env.SUPABASE_SERVICE_ROLE_KEY,
      )
    : new FsBlobStore(resolve(root, '.data/blobs'));

const doc = JSON.parse(await readFile(resolve(process.cwd(), file), 'utf8'));
const res = await publishTrip({
  doc,
  store,
  ...(values.slug ? { slug: values.slug } : {}),
  ...(values['no-images'] ? {} : { renderImages: renderTripImages }),
});
if (!res.ok) {
  console.error(`Invalid trip:\n${res.text}`);
  process.exit(1);
}
const origin = process.env.PUBLIC_ORIGIN ?? 'http://localhost:5173';
console.log(`Published v${res.version}: ${origin}/t/${res.slug}`);
