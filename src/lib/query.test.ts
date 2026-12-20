import { describe, expect, it } from "vitest";
import sample from "./__fixtures__/estaciones-terrestres.real-sample.json";
import { distanceKm } from "./geo";
import { normalize, type RawResponse } from "./normalize";
import {
  applyDiscount,
  DEFAULT_TRIP,
  EMPTY_FILTERS,
  netSavings,
  parseDiscounts,
  parseTrip,
  priceTiers,
  savings,
  selectRows,
  sortRows,
  summarize,
  tierOf,
  withinBounds,
  type QueryContext,
  type Row,
} from "./query";

const { stations } = normalize(sample as RawResponse);
const ctx: QueryContext = { origin: null, favorites: new Set(), unchanged: {}, discounts: [], now: new Date("2026-12-16T12:00:00Z") };
const puertaDelSol = { lat: 40.4169, lon: -3.7035 };

describe("distanceKm", () => {
  it("computes great-circle distance", () => {
    expect(distanceKm({ lat: 40.4169, lon: -3.7035 }, { lat: 41.3874, lon: 2.1686 })).toBeCloseTo(505, -1);
    expect(distanceKm(puertaDelSol, puertaDelSol)).toBe(0);
  });
});

describe("selectRows", () => {
  it("only includes stations that sell the selected fuel", () => {
    const rows = selectRows(stations, { fuelIds: ["g95e5"] }, EMPTY_FILTERS, ctx);
    expect(rows.map((r) => r.station.id)).not.toContain("14377");
    expect(rows.map((r) => r.station.id)).not.toContain("14612");
    expect(rows.every((r) => r.price === r.station.prices.g95e5)).toBe(true);
  });

  it("returns nothing for a fuel nobody sells", () => {
    expect(selectRows(stations, { fuelIds: ["bie"] }, EMPTY_FILTERS, ctx)).toEqual([]);
  });

  it("averages the fuels in general mode and skips stations that do not sell all of them", () => {
    const fuelIds = ["g95e5", "goa"];
    const rows = selectRows(stations, { fuelIds, average: true }, EMPTY_FILTERS, ctx);
    expect(rows).toHaveLength(stations.filter((s) => fuelIds.every((id) => s.prices[id] !== undefined)).length);
    for (const r of rows) {
      expect(r.price).toBeCloseTo((r.station.prices.g95e5 + r.station.prices.goa) / 2, 2);
      expect(r.fuelId).toBeNull();
    }
  });

  it("uses the cheapest fuel of the family at each station", () => {
    const family = ["goa", "goap"];
    const rows = selectRows(stations, { fuelIds: family }, EMPTY_FILTERS, ctx);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const sold = family.map((id) => r.station.prices[id]).filter((p) => p !== undefined);
      expect(r.price).toBe(Math.min(...sold));
      expect(r.station.prices[r.fuelId!]).toBe(r.price);
    }
  });

  it("filters by brand, province and price range", () => {
    const rows = selectRows(
      stations,
      { fuelIds: ["g95e5"] },
      { ...EMPTY_FILTERS, brands: ["REPSOL"], provinceId: "28", priceMax: 1.6 },
      ctx,
    );
    expect(rows.map((r) => r.station.id)).toEqual(["3178"]);
  });

  it("filters by radius from the origin and computes distance", () => {
    const rows = selectRows(stations, { fuelIds: ["g95e5"] }, { ...EMPTY_FILTERS, radiusKm: 5 }, { ...ctx, origin: puertaDelSol });
    expect(rows.map((r) => r.station.id).sort()).toEqual(["10943", "3213", "3217", "4520"]);
    expect(rows.every((r) => r.distanceKm !== null && r.distanceKm <= 5)).toBe(true);
  });

  it("keeps stations without valid coordinates when no radius is set, with unknown distance", () => {
    const rows = selectRows(stations, { fuelIds: ["g95e5"] }, EMPTY_FILTERS, { ...ctx, origin: puertaDelSol });
    expect(rows.find((r) => r.station.id === "11988")?.distanceKm).toBeNull();
  });

  it("filters favorites and open stations", () => {
    const favorites = selectRows(stations, { fuelIds: ["g95e5"] }, { ...EMPTY_FILTERS, favoritesOnly: true }, {
      ...ctx,
      favorites: new Set(["3213"]),
    });
    expect(favorites.map((r) => r.station.id)).toEqual(["3213"]);

    const night = { ...ctx, now: new Date("2026-12-16T23:30:00Z") };
    const open = selectRows(stations, { fuelIds: ["g95e5"] }, { ...EMPTY_FILTERS, openNow: true, provinceId: "28" }, night);
    expect(open.map((r) => r.station.id).sort()).toEqual(["3213", "3217"]);
  });
});

describe("hideUnchanged", () => {
  it("leaves out stations whose prices have not changed in a week", () => {
    const all = selectRows(stations, { fuelIds: ["g95e5"] }, EMPTY_FILTERS, ctx);
    const unchanged = { [all[0].station.id]: 9 };
    const rows = selectRows(stations, { fuelIds: ["g95e5"] }, { ...EMPTY_FILTERS, hideUnchanged: true }, { ...ctx, unchanged });
    expect(rows).toHaveLength(all.length - 1);
    expect(rows.some((r) => r.station.id === all[0].station.id)).toBe(false);
  });
});

describe("withinBounds", () => {
  it("keeps rows inside the map view and drops rows without coordinates", () => {
    const rows = selectRows(stations, { fuelIds: ["g95e5"] }, EMPTY_FILTERS, ctx);
    const madrid = withinBounds(rows, { west: -3.8, south: 40.35, east: -3.6, north: 40.45 });
    expect(madrid.map((r) => r.station.id).sort()).toEqual(["10943", "3213", "3217", "4520"]);
  });
});

describe("sortRows", () => {
  const rows = selectRows(stations, { fuelIds: ["g95e5"] }, { ...EMPTY_FILTERS, provinceId: "28" }, { ...ctx, origin: puertaDelSol });

  it("sorts by price ascending and descending", () => {
    expect(sortRows(rows, "price-asc").map((r) => r.price)).toEqual([1.559, 1.559, 1.579, 1.629, 1.649]);
    expect(sortRows(rows, "price-desc")[0].price).toBe(1.649);
  });

  it("breaks price ties by distance", () => {
    expect(sortRows(rows, "price-asc").slice(0, 2).map((r) => r.station.id)).toEqual(["3213", "4520"]);
  });

  it("sorts by distance and by name", () => {
    expect(sortRows(rows, "distance")[0].station.id).toBe("3217");
    expect(sortRows(rows, "name").map((r) => r.station.brand)).toEqual([
      "BALLENOIL",
      "BLANCA",
      "CEPSA",
      "REPSOL",
      "REPSOL",
    ]);
  });

  it("does not mutate its input", () => {
    const copy = [...rows];
    sortRows(rows, "price-desc");
    expect(rows).toEqual(copy);
  });
});

describe("price tiers", () => {
  it("splits prices into thirds", () => {
    const tiers = priceTiers([1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.0])!;
    expect(tierOf(1.4, tiers)).toBe("low");
    expect(tierOf(1.7, tiers)).toBe("mid");
    expect(tierOf(2.0, tiers)).toBe("high");
  });

  it("does not color when there are too few prices to compare", () => {
    expect(priceTiers([1.5, 1.6])).toBeNull();
    expect(tierOf(1.5, null)).toBeNull();
  });

  it("marks everything as competitive when all prices are equal", () => {
    expect(tierOf(1.5, priceTiers([1.5, 1.5, 1.5]))).toBe("low");
  });
});

describe("savings and summary", () => {
  it("computes savings rounded to cents", () => {
    expect(savings(1.649, 1.559, 50)).toBe(4.5);
    expect(savings(1.559, 1.649, 40)).toBe(-3.6);
  });

  it("summarizes count, minimum and average", () => {
    const rows = selectRows(stations, { fuelIds: ["g95e5"] }, { ...EMPTY_FILTERS, provinceId: "28" }, ctx);
    expect(summarize(rows)).toEqual({ count: 5, min: 1.559, avg: expect.closeTo(1.595, 3) });
    expect(summarize([])).toBeNull();
  });
});

describe("netSavings", () => {
  const row = (i: number, price: number, distanceKm: number | null): Row => ({
    station: stations[i],
    price,
    fuelId: "g95e5",
    listPrice: price,
    distanceKm,
  });
  const rows = [row(0, 1.6, 1), row(1, 1.5, 4), row(2, 1.55, 20), row(3, 1.4, null)];

  it("compares each station with the nearest one, subtracting the fuel spent on the extra round trip", () => {
    const result = netSavings(rows, DEFAULT_TRIP)!;
    expect(result.referenceId).toBe(stations[0].id);
    expect(Object.fromEntries(result.net)).toEqual({
      [stations[0].id]: 0,
      [stations[1].id]: 3.46,
      [stations[2].id]: -1.53,
    });
  });

  it("sorts by the largest net saving", () => {
    const { net } = netSavings(rows, DEFAULT_TRIP)!;
    expect(sortRows(rows, "savings", net).map((r) => r.station.id)).toEqual(
      [1, 0, 2, 3].map((i) => stations[i].id),
    );
  });

  it("uses the nearest station whose prices are up to date as the reference", () => {
    expect(netSavings(rows, DEFAULT_TRIP, { [stations[0].id]: 12 })!.referenceId).toBe(stations[1].id);
  });

  it("needs at least one station with a distance", () => {
    expect(netSavings([row(0, 1.6, null)], DEFAULT_TRIP)).toBeNull();
  });
});

describe("parseTrip", () => {
  it("reads stored values and falls back to the defaults for invalid ones", () => {
    expect(parseTrip(JSON.stringify({ amount: 55, consumption: 7.5 }))).toEqual({ amount: 55, consumption: 7.5 });
    expect(parseTrip(JSON.stringify({ amount: 0, consumption: "x" }))).toEqual(DEFAULT_TRIP);
    expect(parseTrip("{roto")).toEqual(DEFAULT_TRIP);
    expect(parseTrip(null)).toEqual(DEFAULT_TRIP);
  });
});

describe("discounts", () => {
  it("takes cents or a percentage off the price", () => {
    expect(applyDiscount(1.549, { brand: "REPSOL", amount: 10, unit: "cts" })).toBe(1.449);
    expect(applyDiscount(1.5, { brand: "REPSOL", amount: 3, unit: "%" })).toBe(1.455);
    expect(applyDiscount(1.5, undefined)).toBe(1.5);
  });

  it("applies the discount to every station of the chain and keeps the list price", () => {
    const rows = selectRows(stations, { fuelIds: ["g95e5"] }, { ...EMPTY_FILTERS, provinceId: "28" }, {
      ...ctx,
      discounts: [{ brand: "REPSOL", amount: 10, unit: "cts" }],
    });
    const repsol = rows.filter((r) => r.station.brand.startsWith("REPSOL"));
    expect(repsol.length).toBeGreaterThan(0);
    for (const r of repsol) expect(r.price).toBeCloseTo(r.listPrice - 0.1, 3);
    for (const r of rows.filter((r) => !r.station.brand.startsWith("REPSOL"))) expect(r.price).toBe(r.listPrice);
  });

  it("ignores stored discounts that are not valid", () => {
    expect(
      parseDiscounts(
        JSON.stringify([
          { brand: "REPSOL", amount: 10, unit: "cts" },
          { brand: "BP", amount: 0, unit: "cts" },
          { brand: "CEPSA", amount: 80, unit: "%" },
          { brand: "", amount: 5, unit: "cts" },
        ]),
      ),
    ).toEqual([{ brand: "REPSOL", amount: 10, unit: "cts" }]);
    expect(parseDiscounts("no")).toEqual([]);
  });
});
