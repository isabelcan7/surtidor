export type LngLat = { lat: number; lon: number };
export type Bounds = { west: number; south: number; east: number; north: number };

const EARTH_RADIUS_KM = 6371;

export function distanceKm(a: LngLat, b: LngLat): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function inBounds(p: LngLat, b: Bounds): boolean {
  return p.lat >= b.south && p.lat <= b.north && p.lon >= b.west && p.lon <= b.east;
}

export function boundsOf(points: LngLat[]): Bounds | null {
  if (!points.length) return null;
  const b = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
  for (const p of points) {
    b.west = Math.min(b.west, p.lon);
    b.east = Math.max(b.east, p.lon);
    b.south = Math.min(b.south, p.lat);
    b.north = Math.max(b.north, p.lat);
  }
  return b;
}
