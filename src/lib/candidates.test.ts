import { describe, expect, it } from "vitest";
import { mergeTowns, type Candidate } from "./candidates";

const candidate = (id: string, type: string, address: string, muni: string, province: string): Candidate => ({
  id,
  type,
  address,
  muni,
  province,
});

describe("mergeTowns", () => {
  it("keeps the town centre with the municipality label when both are the same place", () => {
    const merged = mergeTowns([
      candidate("1300000108", "poblacion", "Alcobendas, Alcobendas", "Alcobendas", "Madrid"),
      candidate("28006", "Municipio", "Alcobendas, Madrid", "Alcobendas", "Madrid"),
      candidate("280060003281", "callejero", "PASEO ALCOBENDAS (DE), Alcobendas", "Alcobendas", "Madrid"),
    ]);
    expect(merged.map((c) => [c.id, c.address])).toEqual([
      ["1300000108", "Alcobendas, Madrid"],
      ["280060003281", "PASEO ALCOBENDAS (DE), Alcobendas"],
    ]);
  });

  it("keeps towns with the same name in different municipalities", () => {
    const places = [
      candidate("1200018824", "poblacion", "San Sebastián, San Sebastián (San Amaro)", "San Amaro", "Ourense"),
      candidate("300006235", "poblacion", "San Sebastián, San Sebastián (Avilés)", "Avilés", "Asturias"),
      candidate("20069", "Municipio", "Donostia/San Sebastián, Gipuzkoa", "Donostia/San Sebastián", "Gipuzkoa"),
    ];
    expect(mergeTowns(places)).toEqual(places);
  });
});
