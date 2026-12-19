import { slugify, titleCase } from "@/lib/format";
import type { Station } from "@/lib/normalize";

export const SEO_FUELS = ["g95e5", "goa"] as const;

export type Area = {
  slug: string;
  name: string;
  stations: Station[];
};

function group(stations: Station[], key: (s: Station) => string, name: (s: Station) => string): Area[] {
  const map = new Map<string, Area>();
  for (const s of stations) {
    const k = key(s);
    if (!k) continue;
    const area = map.get(k) ?? { slug: slugify(name(s)), name: titleCase(name(s)), stations: [] };
    area.stations.push(s);
    map.set(k, area);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export function provinces(stations: Station[]): Area[] {
  return group(stations, (s) => s.provinceId, (s) => s.province);
}

export function municipalities(province: Area): Area[] {
  return group(province.stations, (s) => s.municipalityId, (s) => s.municipality);
}

export function findArea(areas: Area[], slug: string): Area | undefined {
  return areas.find((a) => a.slug === slug);
}

export function cheapest(stations: Station[], fuelId: string, limit: number): Station[] {
  return stations
    .filter((s) => s.prices[fuelId] !== undefined)
    .sort((a, b) => a.prices[fuelId] - b.prices[fuelId])
    .slice(0, limit);
}

export function average(stations: Station[], fuelId: string): number | null {
  const prices = stations.map((s) => s.prices[fuelId]).filter((p): p is number => p !== undefined);
  return prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : null;
}
