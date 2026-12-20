import { describe, expect, it } from "vitest";
import { cheapestFuelId, findChoice, groupFuels, KNOWN_FUELS, type FuelStats } from "./fuels";

const fuels: FuelStats[] = KNOWN_FUELS.map((f, i) => ({ ...f, count: 1, min: 1 + i / 10, max: 2 + i / 10, median: 1.5 }));

describe("groupFuels", () => {
  it("groups petrol and diesel by type and keeps every fuel exactly once", () => {
    const groups = groupFuels(fuels);
    expect(groups.map((g) => [g.label, g.fuels.map((f) => f.id)])).toEqual([
      ["Gasolina 95", ["g95e5", "g95e10", "g95e5p", "g95e25", "g95e85"]],
      ["Gasolina 98", ["g98e5", "g98e10"]],
      ["Otras gasolinas", ["grenov", "bie"]],
      ["Diésel", ["goa", "goap", "hvo"]],
      ["Diésel especial (no para cualquier coche)", ["bio", "gob"]],
      ["Gas", ["glp", "gnc", "gnl", "bgnc", "bgnl"]],
      ["Otros", ["h2", "adblue"]],
    ]);
    expect(groups[0].allLabel).toBe("Gasolina 95 (todas)");
    expect(groups.flatMap((g) => g.fuels.map((f) => f.id)).sort()).toEqual(KNOWN_FUELS.map((f) => f.id).sort());
  });

  it("keeps fuels it does not know and drops empty groups", () => {
    const unknown = { ...fuels[0], id: "nuevo", label: "Nuevo" };
    expect(groupFuels([unknown])).toEqual([{ label: "Otros", fuels: [unknown] }]);
  });
});

describe("findChoice", () => {
  const groups = groupFuels(fuels);

  it("resolves a whole family with the price range of its fuels", () => {
    expect(findChoice(groups, "g95")).toMatchObject({ label: "Gasolina 95", fuelIds: ["g95e5", "g95e10", "g95e5p", "g95e25", "g95e85"], min: 1, max: 2.4 });
  });

  it("resolves a single fuel and rejects unknown ids", () => {
    expect(findChoice(groups, "g95e5")).toMatchObject({ label: "Gasolina 95 E5", fuelIds: ["g95e5"] });
    expect(findChoice(groups, "nada")).toBeUndefined();
  });
});

describe("cheapestFuelId", () => {
  it("picks the cheapest fuel on sale and prefers the first one on a tie", () => {
    expect(cheapestFuelId({ goa: 1.6, goap: 1.5 }, ["goa", "goap"])).toBe("goap");
    expect(cheapestFuelId({ goa: 1.5, goap: 1.5 }, ["goa", "goap"])).toBe("goa");
    expect(cheapestFuelId({ goap: 1.7 }, ["goa", "goap"])).toBe("goap");
    expect(cheapestFuelId({ g95e5: 1.4 }, ["goa", "goap"])).toBeUndefined();
  });
});
