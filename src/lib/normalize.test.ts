import { describe, expect, it } from "vitest";
import sample from "./__fixtures__/estaciones-terrestres.real-sample.json";
import { InvalidSourceError, normalize, parseDecimal, parseSourceDate, type RawResponse } from "./normalize";

const raw = sample as RawResponse;

describe("parseDecimal", () => {
  it("parses Spanish decimal commas", () => {
    expect(parseDecimal("1,699")).toBe(1.699);
    expect(parseDecimal("-1,539167")).toBe(-1.539167);
  });

  it("returns null for empty or non-numeric values", () => {
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("   ")).toBeNull();
    expect(parseDecimal(undefined)).toBeNull();
    expect(parseDecimal("n/d")).toBeNull();
  });
});

describe("parseSourceDate", () => {
  it("interprets the official date as peninsular time in winter (UTC+1)", () => {
    expect(parseSourceDate("25/11/2026 21:19:49")).toBe("2026-11-25T20:19:49.000Z");
  });

  it("interprets the official date as peninsular time in summer (UTC+2)", () => {
    expect(parseSourceDate("15/07/2026 10:00:00")).toBe("2026-07-15T08:00:00.000Z");
  });

  it("accepts the single-digit hour used by the daily history", () => {
    expect(parseSourceDate("17/12/2026 0:00:00")).toBe("2026-12-16T23:00:00.000Z");
  });

  it("rejects unparseable dates", () => {
    expect(() => parseSourceDate("ayer")).toThrow(InvalidSourceError);
  });
});

describe("normalize (real MITECO sample)", () => {
  const snapshot = normalize(raw);
  const byId = (id: string) => snapshot.stations.find((s) => s.id === id)!;

  it("keeps every station and the source date", () => {
    expect(snapshot.stations).toHaveLength(raw.ListaEESSPrecio.length);
    expect(snapshot.sourceDate).toBe("2026-11-25T20:19:49.000Z");
  });

  it("maps fields and prices", () => {
    expect(byId("4375")).toMatchObject({
      brand: "Nº 10.935",
      address: "AVENIDA CASTILLA LA MANCHA, 26",
      postalCode: "02250",
      municipality: "Abengibre",
      province: "ALBACETE",
      provinceId: "02",
      lat: 39.211417,
      lon: -1.539167,
      schedule: "L-D: 07:00-22:00",
      prices: { goa: 1.699, gob: 1.499, g95e5: 1.399 },
    });
  });

  it("omits fuels a station does not sell instead of storing zero or null", () => {
    expect(byId("14377").prices).toEqual({ goa: 1.699 });
    expect("g95e5" in byId("14377").prices).toBe(false);
  });

  it("nulls coordinates outside Spain, including zeros and swapped lat/lon", () => {
    for (const id of ["11988", "16499", "16268"]) {
      expect(byId(id).lat).toBeNull();
      expect(byId(id).lon).toBeNull();
    }
    expect(snapshot.quality.invalidCoords).toEqual(["11988", "16499", "16268"]);
  });

  it("accepts Canary Islands coordinates", () => {
    expect(byId("7776").lat).toBeCloseTo(28.125444);
  });

  it("builds a fuel catalog only from fuels with at least one price", () => {
    const ids = snapshot.fuels.map((f) => f.id);
    expect(ids).toContain("h2");
    expect(ids).toContain("gnc");
    expect(ids).not.toContain("bie");
    expect(snapshot.fuels.find((f) => f.id === "h2")).toMatchObject({ count: 1, min: 19.99, unit: "€/kg" });
    expect(snapshot.fuels.find((f) => f.id === "g95e5")).toMatchObject({ unit: "€/l", min: 1.379, max: 1.799 });
  });

  it("drops duplicates and stations without id", () => {
    const first = raw.ListaEESSPrecio[0];
    const result = normalize({ ...raw, ListaEESSPrecio: [first, { ...first }, { ...first, IDEESS: "" }] });
    expect(result.stations).toHaveLength(1);
    expect(result.quality).toMatchObject({ duplicates: 1, missingId: 1 });
  });

  it("discards out-of-range or malformed prices and counts them", () => {
    const first = raw.ListaEESSPrecio[0];
    const result = normalize({
      ...raw,
      ListaEESSPrecio: [{ ...first, "Precio Gasoleo A": "0,000", "Precio Gasoleo B": "abc" }],
    });
    expect(result.stations[0].prices).toEqual({ g95e5: 1.399 });
    expect(result.quality.invalidPrices).toBe(2);
  });

  it("adds unknown price fields to the catalog dynamically", () => {
    const first = raw.ListaEESSPrecio[0];
    const result = normalize({ ...raw, ListaEESSPrecio: [{ ...first, "Precio Gasolina Sintética": "2,100" }] });
    expect(result.fuels.find((f) => f.id === "gasolina-sintetica")).toMatchObject({
      label: "Gasolina Sintética",
      count: 1,
    });
  });

  it("rejects responses that are not OK", () => {
    expect(() => normalize({ ...raw, ResultadoConsulta: "ERROR" })).toThrow(InvalidSourceError);
  });
});
