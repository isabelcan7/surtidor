import { describe, expect, it } from "vitest";
import { fuelSeries, isoDayInMadrid, samePrices, weekComparison, type HistoryPoint } from "./history";

const points: HistoryPoint[] = [
  { date: "2026-12-10", prices: { g95e5: 1.5, goa: 1.4 } },
  { date: "2026-12-11", prices: { goa: 1.41 } },
  { date: "2026-12-12", prices: { g95e5: 1.52 } },
  { date: "2026-12-17", prices: { g95e5: 1.48 } },
];

describe("fuelSeries", () => {
  it("keeps only days that have a price for the fuel and ends with the current price", () => {
    expect(fuelSeries(points, "g95e5", { date: "2026-12-18", price: 1.45 })).toEqual([
      { date: "2026-12-10", price: 1.5 },
      { date: "2026-12-12", price: 1.52 },
      { date: "2026-12-17", price: 1.48 },
      { date: "2026-12-18", price: 1.45 },
    ]);
  });

  it("lets the current price replace a history entry for the same day", () => {
    const series = fuelSeries(points, "g95e5", { date: "2026-12-17", price: 1.49 });
    expect(series.at(-1)).toEqual({ date: "2026-12-17", price: 1.49 });
    expect(series.filter((p) => p.date === "2026-12-17")).toHaveLength(1);
  });

  it("returns nothing for a fuel the station never sold", () => {
    expect(fuelSeries(points, "glp")).toEqual([]);
  });
});

describe("weekComparison", () => {
  it("compares the last price with the average of the previous seven days", () => {
    const series = [
      { date: "2026-12-09", price: 1.6 },
      { date: "2026-12-12", price: 1.5 },
      { date: "2026-12-15", price: 1.52 },
      { date: "2026-12-18", price: 1.45 },
    ];
    expect(weekComparison(series)).toEqual({ average: 1.51, diff: -0.06, days: 2 });
  });

  it("needs at least two previous days", () => {
    expect(weekComparison([{ date: "2026-12-17", price: 1.5 }, { date: "2026-12-18", price: 1.4 }])).toBeNull();
  });
});

describe("isoDayInMadrid", () => {
  it("uses the peninsular calendar day", () => {
    expect(isoDayInMadrid("2026-12-16T23:00:00.000Z")).toBe("2026-12-17");
  });
});

describe("samePrices", () => {
  it("needs the same fuels with the same prices", () => {
    expect(samePrices({ g95e5: 1.48, goa: 1.4 }, { goa: 1.4, g95e5: 1.48 })).toBe(true);
    expect(samePrices({ g95e5: 1.48 }, { g95e5: 1.47 })).toBe(false);
    expect(samePrices({ g95e5: 1.48 }, { g95e5: 1.48, goa: 1.4 })).toBe(false);
    expect(samePrices({}, {})).toBe(false);
  });
});
