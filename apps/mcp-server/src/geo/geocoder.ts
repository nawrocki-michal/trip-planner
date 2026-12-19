import type { PLACE_CATEGORIES } from '@trip-planner/schema';
import type { Repo } from '../store/types.ts';
import { haversineKm } from './distance.ts';

export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

export interface GeoResult {
  name: string;
  lat: number;
  lng: number;
  address?: string;
  category: PlaceCategory;
  provider: string;
  provider_id: string;
  /** ISO 3166-1 alpha-2, upper case, when the provider gives it. */
  country?: string;
  /** Other names of the place (local, official, other languages), used only for matching. */
  alt_names?: string[];
}

export interface GeoQuery {
  /** Place name as the model extracted it, e.g. "Miradouro da Senhora do Monte". */
  name: string;
  /** Extra context: city or area, e.g. "Lisbon". */
  hint?: string;
  near?: { lat: number; lng: number };
}

export interface Geocoder {
  readonly provider: string;
  search(q: GeoQuery): Promise<GeoResult[]>;
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1);

/** 0–1: how well a result matches the requested name and area. */
export function confidence(q: GeoQuery, r: GeoResult): number {
  const want = new Set(normalize(q.name));
  // The provider may answer in English ("Flea Market") for a local name ("Feira da Ladra"):
  // the best match among all its names counts.
  const nameScore = (name: string) => {
    const got = new Set(normalize(name));
    const common = [...want].filter((w) => got.has(w)).length;
    return want.size ? common / Math.max(want.size, Math.min(got.size, want.size + 2)) : 0;
  };
  let score = Math.max(nameScore(r.name), ...(r.alt_names ?? []).map(nameScore));
  if (q.near) {
    const km = haversineKm(q.near, r);
    if (km > 150) score *= 0.3;
    else if (km > 50) score *= 0.7;
  }
  return Math.round(Math.min(1, score) * 100) / 100;
}

function categoryFrom(tags: string[]): PlaceCategory {
  const t = tags.join(' ');
  const map: [RegExp, PlaceCategory][] = [
    [/restaurant|food|meal|bakery/, 'food'],
    [/cafe|coffee/, 'cafe'],
    [/bar|pub|night_club|biergarten/, 'bar'],
    [/viewpoint|observation/, 'viewpoint'],
    [/museum|gallery|art/, 'museum'],
    [/beach/, 'beach'],
    [/ski|aerialway|piste/, 'ski'],
    [/park|natural|peak|nature|forest|waterfall|lake/, 'nature'],
    [/shop|store|market|mall/, 'shop'],
    [/hotel|lodging|guest_house|hostel|apartment/, 'stay'],
    [/station|airport|transit|bus|train/, 'transport'],
    [/attraction|monument|castle|church|landmark|tourist|historic|place_of_worship/, 'sight'],
    [/amusement|zoo|aquarium|stadium|theme_park|sport/, 'activity'],
  ];
  return map.find(([re]) => re.test(t))?.[1] ?? 'other';
}

/** OpenStreetMap Nominatim: free, 1 request per second, identify yourself (usage policy). */
export class NominatimGeocoder implements Geocoder {
  readonly provider = 'nominatim';
  private queue: Promise<unknown> = Promise.resolve();
  private readonly baseUrl: string;
  private readonly contact: string;
  private readonly fetchImpl: typeof fetch;
  private readonly minIntervalMs: number;
  constructor(baseUrl: string, contact: string, fetchImpl: typeof fetch = fetch, minIntervalMs = 1100) {
    this.baseUrl = baseUrl;
    this.contact = contact;
    this.fetchImpl = fetchImpl;
    this.minIntervalMs = minIntervalMs;
  }

  search(q: GeoQuery): Promise<GeoResult[]> {
    const run = this.queue.then(() => this.request(q));
    this.queue = run.then(
      () => new Promise((r) => setTimeout(r, this.minIntervalMs)),
      () => new Promise((r) => setTimeout(r, this.minIntervalMs)),
    );
    return run;
  }

  /**
   * Tries the most precise query first and stops at the first hit:
   * 1. the bare name inside the destination's box (models often repeat the city in the name or put a
   *    description in `hint`, and "Cristo Rei, Lisbon" picks a namesake while the statue is in Almada),
   * 2. name + hint (skipped when the name already contains the hint),
   * 3. the bare name anywhere, the box only as a preference.
   */
  private async request(q: GeoQuery): Promise<GeoResult[]> {
    const hint = q.hint?.trim();
    const attempts: { text: string; bounded: boolean }[] = [];
    if (q.near) attempts.push({ text: q.name, bounded: true });
    if (hint && !q.name.toLowerCase().includes(hint.toLowerCase()))
      attempts.push({ text: `${q.name}, ${hint}`, bounded: false });
    attempts.push({ text: q.name, bounded: false });
    for (const [i, a] of attempts.entries()) {
      if (i > 0) await new Promise((r) => setTimeout(r, this.minIntervalMs));
      const rows = await this.query(a.text, q.near, a.bounded);
      if (rows.length) return rows;
    }
    return [];
  }

  private async query(text: string, near: GeoQuery['near'], bounded: boolean): Promise<GeoResult[]> {
    const u = new URL('/search', this.baseUrl);
    u.searchParams.set('q', text);
    u.searchParams.set('format', 'jsonv2');
    u.searchParams.set('limit', '3');
    u.searchParams.set('accept-language', 'en');
    u.searchParams.set('addressdetails', '1');
    u.searchParams.set('namedetails', '1');
    if (near) {
      const d = 0.5;
      u.searchParams.set('viewbox', `${near.lng - d},${near.lat + d},${near.lng + d},${near.lat - d}`);
      if (bounded) u.searchParams.set('bounded', '1');
    }
    const res = await this.fetchImpl(u, { headers: { 'user-agent': `Trip Planner/1.0 (${this.contact})` } });
    if (!res.ok) throw new Error(`nominatim ${res.status}`);
    const rows = (await res.json()) as {
      osm_type: string;
      osm_id: number;
      lat: string;
      lon: string;
      name?: string;
      display_name: string;
      category?: string;
      type?: string;
      address?: { country_code?: string };
      namedetails?: Record<string, string>;
    }[];
    return rows.map((r) => ({
      name: r.name || r.display_name.split(',')[0]!,
      lat: Number(r.lat),
      lng: Number(r.lon),
      address: r.display_name,
      category: categoryFrom([r.category ?? '', r.type ?? '']),
      provider: this.provider,
      provider_id: `${r.osm_type}/${r.osm_id}`,
      ...(r.address?.country_code ? { country: r.address.country_code.toUpperCase() } : {}),
      ...(r.namedetails ? { alt_names: [...new Set(Object.values(r.namedetails))].slice(0, 20) } : {}),
    }));
  }
}

/** Google Places API (New) Text Search with a minimal field mask (cheapest SKU that has coordinates). */
export class GooglePlacesGeocoder implements Geocoder {
  readonly provider = 'google';
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  constructor(apiKey: string, fetchImpl: typeof fetch = fetch) {
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
  }

  async search(q: GeoQuery): Promise<GeoResult[]> {
    const res = await this.fetchImpl('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': this.apiKey,
        'x-goog-fieldmask':
          'places.id,places.displayName,places.formattedAddress,places.location,places.types',
      },
      body: JSON.stringify({
        textQuery: q.hint ? `${q.name}, ${q.hint}` : q.name,
        languageCode: 'en',
        maxResultCount: 3,
        ...(q.near
          ? {
              locationBias: {
                circle: { center: { latitude: q.near.lat, longitude: q.near.lng }, radius: 50000 },
              },
            }
          : {}),
      }),
    });
    if (!res.ok) throw new Error(`google places ${res.status}: ${await res.text()}`);
    const body = (await res.json()) as {
      places?: {
        id: string;
        displayName?: { text: string };
        formattedAddress?: string;
        location: { latitude: number; longitude: number };
        types?: string[];
      }[];
    };
    return (body.places ?? []).map((p) => ({
      name: p.displayName?.text ?? q.name,
      lat: p.location.latitude,
      lng: p.location.longitude,
      ...(p.formattedAddress ? { address: p.formattedAddress } : {}),
      category: categoryFrom(p.types ?? []),
      provider: this.provider,
      provider_id: p.id,
    }));
  }
}

/**
 * Cache in front of a provider. Google allows caching place IDs indefinitely but
 * coordinates only for 30 days, so entries expire after 30 days for every provider.
 */
export class CachedGeocoder implements Geocoder {
  readonly provider: string;
  private readonly inner: Geocoder;
  private readonly repo: Repo;
  constructor(inner: Geocoder, repo: Repo) {
    this.inner = inner;
    this.repo = repo;
    this.provider = inner.provider;
  }

  async search(q: GeoQuery): Promise<GeoResult[]> {
    const key = JSON.stringify([
      q.name.trim().toLowerCase(),
      q.hint?.trim().toLowerCase() ?? '',
      q.near ? [q.near.lat.toFixed(2), q.near.lng.toFixed(2)] : null,
    ]);
    const hit = await this.repo.cacheGet(this.provider, key, 30);
    if (hit) return hit as GeoResult[];
    const results = await this.inner.search(q);
    // An empty answer is not cached: a retry with the same name must reach the provider again.
    if (results.length) await this.repo.cachePut(this.provider, key, results);
    return results;
  }
}
