export interface LatLng {
  lat: number;
  lng: number;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Rough door-to-door time. Straight-line distance × detour factor at a typical speed;
 * good enough to order days and spot unrealistic plans, not for navigation.
 */
const PROFILES = {
  walk: { detour: 1.3, kmh: 4.5 },
  public: { detour: 1.4, kmh: 18 },
  car: { detour: 1.35, kmh: 60 },
} as const;
export type TravelMode = keyof typeof PROFILES;

export function travelMinutes(a: LatLng, b: LatLng, mode: TravelMode): number {
  const p = PROFILES[mode];
  const km = haversineKm(a, b) * p.detour;
  const overhead = mode === 'public' ? 8 : mode === 'car' ? 5 : 0;
  return Math.round((km / p.kmh) * 60 + overhead);
}

/**
 * Groups points around bases (stays) or, without bases, greedily within `radiusKm`.
 * Deterministic: same input, same clusters.
 */
export function cluster<T extends LatLng & { id: string }>(
  points: T[],
  bases: (LatLng & { name: string })[],
  radiusKm = 3,
): { center: LatLng; label: string; members: T[] }[] {
  if (bases.length) {
    const groups = bases.map((b) => ({
      center: { lat: b.lat, lng: b.lng },
      label: b.name,
      members: [] as T[],
    }));
    for (const p of points) {
      let best = 0;
      let bestKm = Number.POSITIVE_INFINITY;
      groups.forEach((g, i) => {
        const km = haversineKm(g.center, p);
        if (km < bestKm) {
          bestKm = km;
          best = i;
        }
      });
      groups[best]!.members.push(p);
    }
    return groups.filter((g) => g.members.length);
  }
  const left = [...points].sort((a, b) => a.id.localeCompare(b.id));
  const out: { center: LatLng; label: string; members: T[] }[] = [];
  while (left.length) {
    const seed = left.shift()!;
    const members = [seed, ...left.filter((p) => haversineKm(seed, p) <= radiusKm)];
    for (const m of members.slice(1)) left.splice(left.indexOf(m), 1);
    const center = {
      lat: members.reduce((s, m) => s + m.lat, 0) / members.length,
      lng: members.reduce((s, m) => s + m.lng, 0) / members.length,
    };
    out.push({ center, label: `Okolice: ${seed.id}`, members });
  }
  return out;
}
