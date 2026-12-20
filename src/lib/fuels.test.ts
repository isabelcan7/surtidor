import { describe, expect, it } from "vitest";
import { choicePrice, DEFAULT_FUEL_ID, findChoice, groupFuels, KNOWN_FUELS, type FuelStats } from "./fuels";

const fuels: FuelStats[] = KNOWN_FUELS.map((f, i) => ({ ...f, count: 1, min: 1 + i / 10, max: 2 + i / 10, median: 1.5 }));

describe("groupFuels", () => {
  it("groups petrol and diesel by type and keeps every fuel exactly once", () => {
    const groups = groupFuels(fuels);
    expect(groups.map((g) => [g.label, g.fuels.map((f) => f.id)])).toEqual([
      ["Sin elegir carburante", []],
      ["Gasolina 95", ["g95e5", "g95e10", "g95e5p", "g95e25", "g95e85"]],
      ["Gasolina 98", ["g98e5", "g98e10"]],
      ["Otras gasolinas", ["grenov", "bie"]],
      ["Diésel", ["goa", "goap", "hvo"]],
      ["Diésel especial (no para cualquier coche)", ["bio", "gob"]],
      ["Gas", ["glp", "gnc", "gnl", "bgnc", "bgnl"]],
      ["Otros", ["h2", "adblue"]],
    ]);
    expect(groups[1].allLabel).toBe("Gasolina 95 (todas)");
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

describe("choicePrice", () => {
  const diesel = { fuelIds: ["goa", "goap"] };

  it("picks the cheapest fuel on sale and prefers the first one on a tie", () => {
    expect(choicePrice({ goa: 1.6, goap: 1.5 }, diesel)).toEqual({ price: 1.5, fuelId: "goap" });
    expect(choicePrice({ goa: 1.5, goap: 1.5 }, diesel)).toEqual({ price: 1.5, fuelId: "goa" });
    expect(choicePrice({ goap: 1.7 }, diesel)).toEqual({ price: 1.7, fuelId: "goap" });
    expect(choicePrice({ g95e5: 1.4 }, diesel)).toBeUndefined();
  });

  it("averages 95 and diesel by default and needs both prices", () => {
    const general = findChoice(groupFuels(fuels), DEFAULT_FUEL_ID)!;
    expect(choicePrice({ g95e5: 1.179, goa: 1.306 }, general)).toEqual({ price: 1.243, fuelId: null });
    expect(choicePrice({ g95e5: 1.179 }, general)).toBeUndefined();
  });
});
