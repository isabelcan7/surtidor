import { brandIndexOf } from "./brands";
import { distanceKm, inBounds, type Bounds, type LngLat } from "./geo";
import type { Station } from "./normalize";
import { openStatus } from "./schedule";

export type SortKey = "price-asc" | "price-desc" | "distance" | "name";

export type Filters = {
  brands: string[];
  priceMin: number | null;
  priceMax: number | null;
  radiusKm: number | null;
  openNow: boolean;
  favoritesOnly: boolean;
  provinceId: string | null;
};

export const EMPTY_FILTERS: Filters = {
  brands: [],
  priceMin: null,
  priceMax: null,
  radiusKm: null,
  openNow: false,
  favoritesOnly: false,
  provinceId: null,
};

export type QueryContext = {
  origin: LngLat | null;
  favorites: ReadonlySet<string>;
  now: Date;
};

export type Row = {
  station: Station;
  price: number;
  distanceKm: number | null;
};

export type Tier = "low" | "mid" | "high";
export type Tiers = { low: number; high: number };

export function selectRows(stations: Station[], fuelId: string, f: Filters, ctx: QueryContext): Row[] {
  const brands = new Set(f.brands);
  const brandKey = brands.size ? brandIndexOf(stations).keyOf : null;
  const rows: Row[] = [];
  for (const s of stations) {
    const price = s.prices[fuelId];
    if (price === undefined) continue;
    if (f.priceMin !== null && price < f.priceMin) continue;
    if (f.priceMax !== null && price > f.priceMax) continue;
    if (brandKey && !brands.has(brandKey(s.brand))) continue;
    if (f.provinceId && s.provinceId !== f.provinceId) continue;
    if (f.favoritesOnly && !ctx.favorites.has(s.id)) continue;
    const hasCoords = s.lat !== null && s.lon !== null;
    const d = ctx.origin && hasCoords ? distanceKm(ctx.origin, { lat: s.lat!, lon: s.lon! }) : null;
    if (f.radiusKm !== null && ctx.origin && (d === null || d > f.radiusKm)) continue;
    if (f.openNow && openStatus(s.schedule, s.provinceId, ctx.now) !== "open") continue;
    rows.push({ station: s, price, distanceKm: d });
  }
  return rows;
}

export function withinBounds(rows: Row[], bounds: Bounds | null): Row[] {
  if (!bounds) return rows;
  return rows.filter((r) => r.station.lat !== null && inBounds({ lat: r.station.lat, lon: r.station.lon! }, bounds));
}

const collator = new Intl.Collator("es", { sensitivity: "base" });

export function sortRows(rows: Row[], sort: SortKey): Row[] {
  const byName = (a: Row, b: Row) => collator.compare(a.station.brand, b.station.brand) || a.price - b.price;
  const compare: Record<SortKey, (a: Row, b: Row) => number> = {
    "price-asc": (a, b) => a.price - b.price || (a.distanceKm ?? 0) - (b.distanceKm ?? 0),
    "price-desc": (a, b) => b.price - a.price,
    distance: (a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.price - b.price,
    name: byName,
  };
  return [...rows].sort(compare[sort]);
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function priceTiers(prices: number[]): Tiers | null {
  if (prices.length < 3) return null;
  const sorted = [...prices].sort((a, b) => a - b);
  return { low: quantile(sorted, 1 / 3), high: quantile(sorted, 2 / 3) };
}

export function tierOf(price: number, tiers: Tiers | null): Tier | null {
  if (!tiers) return null;
  if (price <= tiers.low) return "low";
  if (price >= tiers.high && tiers.high > tiers.low) return "high";
  return tiers.high > tiers.low ? "mid" : "high";
}

export function savings(referencePrice: number, alternativePrice: number, amount: number): number {
  return Math.round((referencePrice - alternativePrice) * amount * 100) / 100;
}

export function summarize(rows: Row[]): { count: number; min: number; avg: number } | null {
  if (!rows.length) return null;
  let min = Infinity;
  let sum = 0;
  for (const r of rows) {
    min = Math.min(min, r.price);
    sum += r.price;
  }
  return { count: rows.length, min, avg: sum / rows.length };
}
