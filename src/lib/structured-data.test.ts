import { describe, expect, it } from "vitest";
import type { Station } from "./normalize";
import { gasStation, gasStationList, jsonLdScript, openingHours } from "./structured-data";

const station: Station = {
  id: "4520",
  brand: "REPSOL",
  address: "AVENIDA DE LA PAZ, 12",
  postalCode: "45001",
  locality: "TOLEDO",
  municipality: "Toledo",
  municipalityId: "1",
  province: "TOLEDO",
  provinceId: "45",
  ccaaId: "7",
  lat: 39.86,
  lon: -4.02,
  schedule: "L-V: 07:00-22:00; S-D: 08:00-14:00",
  side: "",
  prices: { g95e5: 1.459, goa: 1.389 },
};
const fuels = [
  { id: "g95e5", label: "Gasolina 95 E5", unit: "€/l" as const },
  { id: "glp", label: "GLP", unit: "€/l" as const },
];

describe("openingHours", () => {
  it("groups the days that share the same hours", () => {
    expect(openingHours(station.schedule)).toEqual([
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((d) => `https://schema.org/${d}`),
        opens: "07:00",
        closes: "22:00",
      },
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["https://schema.org/Saturday", "https://schema.org/Sunday"],
        opens: "08:00",
        closes: "14:00",
      },
    ]);
  });

  it("writes 24h as open from 00:00 to 23:59 and skips schedules it cannot read", () => {
    expect(openingHours("L-D: 24H")).toEqual([expect.objectContaining({ opens: "00:00", closes: "23:59" })]);
    expect(openingHours("Consultar")).toBeUndefined();
  });
});

describe("gasStation", () => {
  it("describes the station with its address, location and the prices it has", () => {
    expect(gasStation(station, fuels)).toMatchObject({
      "@type": "GasStation",
      name: "REPSOL",
      address: { streetAddress: "Avenida De La Paz, 12", postalCode: "45001", addressLocality: "Toledo", addressCountry: "ES" },
      geo: { latitude: 39.86, longitude: -4.02 },
      makesOffer: [
        {
          itemOffered: { name: "Gasolina 95 E5" },
          price: "1.459",
          priceCurrency: "EUR",
          priceSpecification: { unitCode: "LTR" },
        },
      ],
    });
  });

  it("leaves out the location and offers when they are unknown", () => {
    const bare = gasStation({ ...station, lat: null, lon: null, prices: {} }, fuels);
    expect(bare).not.toHaveProperty("geo");
    expect(bare.makesOffer).toBeUndefined();
  });
});

describe("gasStationList", () => {
  it("numbers the stations and escapes markup for the script tag", () => {
    const list = gasStationList([station, { ...station, brand: "</script>" }], fuels, "Gasolineras en Toledo");
    expect(list.itemListElement.map((e) => e.position)).toEqual([1, 2]);
    expect(jsonLdScript(list)).not.toContain("</script>");
  });
});
