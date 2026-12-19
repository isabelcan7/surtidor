import { titleCase } from "./format";
import type { FuelDef } from "./fuels";
import type { Station } from "./normalize";
import { parseSchedule } from "./schedule";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const UNIT_CODE: Record<string, string> = { "€/l": "LTR", "€/kg": "KGM" };

const clock = (minutes: number) =>
  minutes >= 1440
    ? "23:59"
    : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function openingHours(schedule: string) {
  const week = parseSchedule(schedule);
  if (!week) return undefined;
  const byHours = new Map<string, string[]>();
  week.forEach((intervals, day) => {
    for (const [start, end] of intervals) {
      const key = `${clock(start)}-${clock(end)}`;
      byHours.set(key, [...(byHours.get(key) ?? []), `https://schema.org/${WEEKDAYS[day]}`]);
    }
  });
  return [...byHours].map(([hours, days]) => {
    const [opens, closes] = hours.split("-");
    return { "@type": "OpeningHoursSpecification", dayOfWeek: days, opens, closes };
  });
}

export function gasStation(s: Station, fuels: Pick<FuelDef, "id" | "label" | "unit">[]) {
  const offers = fuels
    .filter((f) => s.prices[f.id] !== undefined)
    .map((f) => ({
      "@type": "Offer",
      itemOffered: { "@type": "Product", name: f.label },
      price: s.prices[f.id].toFixed(3),
      priceCurrency: "EUR",
      ...(UNIT_CODE[f.unit] && {
        priceSpecification: {
          "@type": "UnitPriceSpecification",
          price: s.prices[f.id].toFixed(3),
          priceCurrency: "EUR",
          unitCode: UNIT_CODE[f.unit],
        },
      }),
    }));
  return {
    "@type": "GasStation",
    name: s.brand || "Gasolinera",
    address: {
      "@type": "PostalAddress",
      streetAddress: titleCase(s.address),
      postalCode: s.postalCode || undefined,
      addressLocality: titleCase(s.locality || s.municipality),
      addressRegion: titleCase(s.province),
      addressCountry: "ES",
    },
    ...(s.lat !== null && s.lon !== null && { geo: { "@type": "GeoCoordinates", latitude: s.lat, longitude: s.lon } }),
    openingHoursSpecification: openingHours(s.schedule),
    makesOffer: offers.length ? offers : undefined,
  };
}

export function gasStationList(stations: Station[], fuels: Pick<FuelDef, "id" | "label" | "unit">[], name: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: stations.length,
    itemListElement: stations.map((s, i) => ({ "@type": "ListItem", position: i + 1, item: gasStation(s, fuels) })),
  };
}

export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
