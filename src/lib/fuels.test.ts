import { describe, expect, it } from "vitest";
import { groupFuels, KNOWN_FUELS } from "./fuels";

describe("groupFuels", () => {
  it("puts the common fuels first and keeps every fuel exactly once", () => {
    const groups = groupFuels(KNOWN_FUELS);
    expect(groups[0].fuels.map((f) => f.label)).toEqual(["Gasolina 95", "Gasolina 98", "Diésel"]);
    expect(groups.flatMap((g) => g.fuels.map((f) => f.id)).sort()).toEqual(KNOWN_FUELS.map((f) => f.id).sort());
  });

  it("keeps fuels it does not know and drops empty groups", () => {
    expect(groupFuels([{ id: "goa" }, { id: "nuevo" }])).toEqual([
      { label: "Los más habituales", fuels: [{ id: "goa" }] },
      { label: "Otros productos", fuels: [{ id: "nuevo" }] },
    ]);
  });
});
