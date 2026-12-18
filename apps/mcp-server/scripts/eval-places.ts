/**
 * Phase 6 acceptance helper: how many places from real TikToks we recognise.
 *
 *   node scripts/eval-places.ts eval/lizbona.json [--geocoder google]
 *
 * Input (JSON): the host model's extraction for each video plus what a human expects:
 * [{ "url": "https://www.tiktok.com/@x/video/…", "hint": "Lisbon",
 *    "extracted": ["Pastéis de Belém"],                      // names Claude extracted from the caption
 *    "expected": [{ "name": "Pastéis de Belém", "lat": 38.6975, "lng": -9.2032 }] }]
 * A place counts as recognised when one geocoded candidate lies within 300 m of the expected
 * point. Goal (ROADMAP): ≥ 70 % of expected places.
 */
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { haversineKm } from '../src/geo/distance.ts';
import { confidence, type Geocoder, GooglePlacesGeocoder, NominatimGeocoder } from '../src/geo/geocoder.ts';
import { tiktokOEmbed } from '../src/ingest/tiktok.ts';

interface Case {
  url: string;
  hint?: string;
  extracted: string[];
  expected: { name: string; lat: number; lng: number }[];
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { geocoder: { type: 'string', default: 'nominatim' } },
});
if (!positionals[0]) throw new Error('Usage: eval-places.ts <cases.json> [--geocoder google|nominatim]');
const cases = JSON.parse(await readFile(positionals[0], 'utf8')) as Case[];
const geocoder: Geocoder =
  values.geocoder === 'google'
    ? new GooglePlacesGeocoder(process.env.GOOGLE_PLACES_API_KEY ?? '')
    : new NominatimGeocoder(
        'https://nominatim.openstreetmap.org',
        process.env.CONTACT_EMAIL ?? 'contact@example.com',
      );

let expectedTotal = 0;
let found = 0;
for (const c of cases) {
  const oe = await tiktokOEmbed(c.url, fetch).catch(() => null);
  console.log(`\n${c.url}\n  caption: ${oe?.caption ?? '(no oEmbed)'}`);
  const points: { name: string; lat: number; lng: number; conf: number }[] = [];
  for (const name of c.extracted) {
    const q = { name, ...(c.hint ? { hint: c.hint } : {}) };
    const best = (await geocoder.search(q))
      .map((r) => ({ ...r, conf: confidence(q, r) }))
      .sort((a, b) => b.conf - a.conf)[0];
    if (best) points.push({ name, lat: best.lat, lng: best.lng, conf: best.conf });
    console.log(
      `  ${name} → ${best ? `${best.name} (${best.lat.toFixed(4)}, ${best.lng.toFixed(4)}, ${Math.round(best.conf * 100)}%)` : 'not found'}`,
    );
  }
  for (const e of c.expected) {
    expectedTotal++;
    const hit = points.some((p) => haversineKm(p, e) <= 0.3);
    if (hit) found++;
    console.log(`  ${hit ? '✓' : '✗'} expected: ${e.name}`);
  }
}
const share = expectedTotal ? found / expectedTotal : 0;
console.log(`\nRecognised: ${found}/${expectedTotal} = ${Math.round(share * 100)}% (goal: ≥ 70%)`);
process.exit(share >= 0.7 ? 0 : 1);
