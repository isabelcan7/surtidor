import { brandIndexOf } from "./brands";
import { choicePrice, type FuelChoice } from "./fuels";
import { distanceKm, inBounds, type Bounds, type LngLat } from "./geo";
import type { Station } from "./normalize";
import { openStatus } from "./schedule";

export type SortKey = "price-asc" | "price-desc" | "distance" | "savings" | "name";

export type Filters = {
  brands: string[];
  priceMin: number | null;
  priceMax: number | null;
  radiusKm: number | null;
  openNow: boolean;
  favoritesOnly: boolean;
  hideUnchanged: boolean;
  provinceId: string | null;
};

export const EMPTY_FILTERS: Filters = {
  brands: [],
  priceMin: null,
  priceMax: null,
  radiusKm: null,
  openNow: false,
  favoritesOnly: false,
  hideUnchanged: false,
  provinceId: null,
};

export type QueryContext = {
  origin: LngLat | null;
  favorites: ReadonlySet<string>;
  unchanged: Readonly<Record<string, number>>;
  discounts: readonly Discount[];
  now: Date;
};

export type Row = {
  station: Station;
  fuelId: string | null;
  price: number;
  listPrice: number;
  distanceKm: number | null;
};

export type Discount = { brand: string; amount: number; unit: "cts" | "%" };

const DISCOUNT_MAX = { cts: 100, "%": 50 } as const;

export const validDiscount = (d: Partial<Discount>): d is Discount =>
  typeof d.brand === "string" &&
  d.brand.length > 0 &&
  (d.unit === "cts" || d.unit === "%") &&
  typeof d.amount === "number" &&
  d.amount > 0 &&
  d.amount <= DISCOUNT_MAX[d.unit];

export function parseDiscounts(raw: string | null): Discount[] {
  try {
    const value = JSON.parse(raw ?? "[]");
    return Array.isArray(value) ? value.filter(validDiscount) : [];
  } catch {
    return [];
  }
}

export function applyDiscount(price: number, d: Discount | undefined): number {
  if (!d) return price;
  const value = d.unit === "cts" ? price - d.amount / 100 : price * (1 - d.amount / 100);
  return Math.max(0, Math.round(value * 1000) / 1000);
}

export type Tier = "low" | "mid" | "high";
export type Tiers = { low: number; high: number };

export function selectRows(
  stations: Station[],
  choice: Pick<FuelChoice, "fuelIds" | "average">,
  f: Filters,
  ctx: QueryContext,
): Row[] {
  const brands = new Set(f.brands);
  const discounts = new Map(ctx.discounts.map((d) => [d.brand, d]));
  const brandKey = brands.size || discounts.size ? brandIndexOf(stations).keyOf : null;
  const rows: Row[] = [];
  for (const s of stations) {
    const sold = choicePrice(s.prices, choice);
    if (!sold) continue;
    const { fuelId, price: listPrice } = sold;
    const key = brandKey?.(s.brand);
    const price = key ? applyDiscount(listPrice, discounts.get(key)) : listPrice;
    if (f.priceMin !== null && price < f.priceMin) continue;
    if (f.priceMax !== null && price > f.priceMax) continue;
    if (brands.size && !brands.has(key!)) continue;
    if (f.provinceId && s.provinceId !== f.provinceId) continue;
    if (f.favoritesOnly && !ctx.favorites.has(s.id)) continue;
    if (f.hideUnchanged && ctx.unchanged[s.id] !== undefined) continue;
    const hasCoords = s.lat !== null && s.lon !== null;
    const d = ctx.origin && hasCoords ? distanceKm(ctx.origin, { lat: s.lat!, lon: s.lon! }) : null;
    if (f.radiusKm !== null && ctx.origin && (d === null || d > f.radiusKm)) continue;
    if (f.openNow && openStatus(s.schedule, s.provinceId, ctx.now) !== "open") continue;
    rows.push({ station: s, fuelId, price, listPrice, distanceKm: d });
  }
  return rows;
}

export function withinBounds(rows: Row[], bounds: Bounds | null): Row[] {
  if (!bounds) return rows;
  return rows.filter((r) => r.station.lat !== null && inBounds({ lat: r.station.lat, lon: r.station.lon! }, bounds));
}

const collator = new Intl.Collator("es", { sensitivity: "base" });

export function sortRows(rows: Row[], sort: SortKey, net?: ReadonlyMap<string, number>): Row[] {
  const netOf = (r: Row) => net?.get(r.station.id) ?? -Infinity;
  const byName = (a: Row, b: Row) => collator.compare(a.station.brand, b.station.brand) || a.price - b.price;
  const compare: Record<SortKey, (a: Row, b: Row) => number> = {
    "price-asc": (a, b) => a.price - b.price || (a.distanceKm ?? 0) - (b.distanceKm ?? 0),
    "price-desc": (a, b) => b.price - a.price,
    distance: (a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.price - b.price,
    savings: (a, b) => netOf(b) - netOf(a) || a.price - b.price,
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

export type Trip = { amount: number; consumption: number };

export const DEFAULT_TRIP: Trip = { amount: 40, consumption: 6 };

const TRIP_LIMITS = { amount: [1, 200], consumption: [1, 30] } as const;

export const validTripValue = (key: keyof Trip, value: number) =>
  Number.isFinite(value) && value >= TRIP_LIMITS[key][0] && value <= TRIP_LIMITS[key][1];

export function parseTrip(raw: string | null): Trip {
  try {
    const value = JSON.parse(raw ?? "null");
    return {
      amount: validTripValue("amount", value?.amount) ? value.amount : DEFAULT_TRIP.amount,
      consumption: validTripValue("consumption", value?.consumption) ? value.consumption : DEFAULT_TRIP.consumption,
    };
  } catch {
    return DEFAULT_TRIP;
  }
}

export function netSavings(
  rows: Row[],
  trip: Trip,
  unchanged: Readonly<Record<string, number>> = {},
): { referenceId: string; net: Map<string, number> } | null {
  const located = rows.filter((r) => r.distanceKm !== null);
  const nearest = (candidates: Row[]) =>
    candidates.reduce<Row | null>((best, r) => (!best || r.distanceKm! < best.distanceKm! ? r : best), null);
  const reference = nearest(located.filter((r) => unchanged[r.station.id] === undefined)) ?? nearest(located);
  if (!reference) return null;
  const net = new Map<string, number>();
  for (const r of located) {
    const extraKm = 2 * Math.max(0, r.distanceKm! - reference.distanceKm!);
    const value = (reference.price - r.price) * trip.amount - ((extraKm * trip.consumption) / 100) * r.price;
    net.set(r.station.id, Math.round(value * 100) / 100);
  }
  return { referenceId: reference.station.id, net };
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
