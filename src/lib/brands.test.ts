import { describe, expect, it } from "vitest";
import { brandIndexOf, chainCandidates, createBrandIndex, NO_BRAND } from "./brands";

const chain = (name: string, count = 8) => Array.from({ length: count }, () => name);

describe("createBrandIndex", () => {
  const index = createBrandIndex([
    ...chain("REPSOL"),
    ...chain("BP"),
    ...chain("GM OIL"),
    "REPSOL BUTANO",
    "BP OIL ESPAÑA, S.A.U.",
    "GM OIL ELCHE",
    "GMOIL",
    "BPX ENERGIA",
    "PETRONORA",
    "ALIARA ENERGÍA",
    "ALIARA ENERGIA",
    "ALIARA ENERGIA",
    "(SIN RÓTULO)",
    "-",
    ...chain("BLANCA"),
    "BLANCA ENERGY",
  ]);

  it("groups station names that start with a chain under that chain", () => {
    expect(index.keyOf("REPSOL BUTANO")).toBe(index.keyOf("REPSOL"));
    expect(index.keyOf("BP OIL ESPAÑA, S.A.U.")).toBe(index.keyOf("BP"));
    expect(index.keyOf("GM OIL ELCHE")).toBe(index.keyOf("GM OIL"));
  });

  it("only groups by prefix under the reviewed chains", () => {
    expect(index.keyOf("BLANCA ENERGY")).not.toBe(index.keyOf("BLANCA"));
  });

  it("does not match a chain name inside another word", () => {
    expect(index.keyOf("BPX ENERGIA")).not.toBe(index.keyOf("BP"));
    expect(index.keyOf("PETRONORA")).toBe("PETRONORA");
  });

  it("merges spelling variants of the same name", () => {
    expect(index.keyOf("GMOIL")).toBe(index.keyOf("GM OIL"));
    expect(index.keyOf("ALIARA ENERGÍA")).toBe(index.keyOf("ALIARA ENERGIA"));
  });

  it("treats empty and 'sin rótulo' names as no brand", () => {
    expect(index.keyOf("")).toBe(NO_BRAND);
    expect(index.keyOf("-")).toBe(NO_BRAND);
    expect(index.keyOf("(SIN RÓTULO)")).toBe(NO_BRAND);
    expect(index.labelOf(NO_BRAND)).toBe("Sin rótulo");
  });

  it("labels a group with the chain's own spelling or the most common variant", () => {
    expect(index.labelOf(index.keyOf("REPSOL BUTANO"))).toBe("REPSOL");
    expect(index.labelOf(index.keyOf("ALIARA ENERGÍA"))).toBe("ALIARA ENERGIA");
  });
});

describe("chainCandidates", () => {
  it("lists frequent names that other names start with and that have not been reviewed yet", () => {
    const brands = [...chain("NUEVAOIL"), "NUEVAOIL TOLEDO", ...chain("REPSOL"), "REPSOL BUTANO", ...chain("BLANCA"), "BLANCA ENERGY", "SOLO 1"];
    expect(chainCandidates(brands)).toEqual([{ name: "NUEVAOIL", stations: 8, variants: ["NUEVAOIL TOLEDO"] }]);
  });
});

describe("brandIndexOf", () => {
  it("reuses the index for the same station list", () => {
    const stations = [{ brand: "REPSOL" }];
    expect(brandIndexOf(stations)).toBe(brandIndexOf(stations));
  });
});
