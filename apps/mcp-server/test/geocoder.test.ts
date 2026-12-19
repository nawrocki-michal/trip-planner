import { expect, test } from 'vitest';
import { confidence, NominatimGeocoder } from '../src/geo/geocoder.ts';

const row = (name: string) => ({
  osm_type: 'node',
  osm_id: 1,
  lat: '38.68',
  lon: '-9.17',
  name,
  display_name: `${name}, Almada, Portugal`,
  category: 'tourism',
  type: 'attraction',
});

function fakeNominatim(answer: (u: URL) => unknown[]) {
  const urls: URL[] = [];
  const fetchImpl = (async (input: URL) => {
    urls.push(input);
    return new Response(JSON.stringify(answer(input)));
  }) as unknown as typeof fetch;
  return { urls, geocoder: new NominatimGeocoder('https://nominatim.test', 'test', fetchImpl, 0) };
}

test('the bare name inside the destination box goes first, so a description in hint does not break it', async () => {
  const { urls, geocoder } = fakeNominatim((u) =>
    u.searchParams.get('q') === 'Cristo Rei' && u.searchParams.get('bounded') === '1'
      ? [row('Cristo Rei')]
      : [],
  );
  const r = await geocoder.search({
    name: 'Cristo Rei',
    hint: 'christ the king statue, almada – viewpoint across the tagus',
    near: { lat: 38.72, lng: -9.14 },
  });
  expect(r[0]?.name).toBe('Cristo Rei');
  expect(urls).toHaveLength(1);
});

test('falls back to name + hint, and skips the hint when the name already has it', async () => {
  const { urls, geocoder } = fakeNominatim(() => []);
  await geocoder.search({
    name: 'Alfama, Lisbon, Portugal',
    hint: 'Lisbon',
    near: { lat: 38.72, lng: -9.14 },
  });
  expect(urls.map((u) => u.searchParams.get('q'))).toEqual([
    'Alfama, Lisbon, Portugal',
    'Alfama, Lisbon, Portugal',
  ]);
  urls.length = 0;
  await geocoder.search({ name: 'Feira da Ladra', hint: 'Lisbon' });
  expect(urls.map((u) => u.searchParams.get('q'))).toEqual(['Feira da Ladra, Lisbon', 'Feira da Ladra']);
});

test('a local name matches a result the provider gave in English', () => {
  const r = {
    name: 'Flea Market',
    alt_names: ['Feira da Ladra', 'Flea Market'],
    lat: 38.715,
    lng: -9.125,
    category: 'shop' as const,
    provider: 'nominatim',
    provider_id: 'way/1',
  };
  expect(confidence({ name: 'Feira da Ladra', near: { lat: 38.72, lng: -9.14 } }, r)).toBe(1);
  expect(confidence({ name: 'Feira da Ladra' }, { ...r, alt_names: [] })).toBe(0);
});
