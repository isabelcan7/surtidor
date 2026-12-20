import { describe, expect, it } from "vitest";
import { upstreamUrl } from "./api/miteco";

const BASE = "https://energia.serviciosmin.gob.es/ServiciosRestCarburantes/PreciosCarburantes/";

describe("upstreamUrl", () => {
  it("only forwards the two MITECO endpoints behind the token", () => {
    expect(upstreamUrl("secreto/EstacionesTerrestres/", "secreto")).toBe(`${BASE}EstacionesTerrestres/`);
    expect(upstreamUrl("secreto/EstacionesTerrestresHist/19-12-2026", "secreto")).toBe(
      `${BASE}EstacionesTerrestresHist/19-12-2026`,
    );
    expect(upstreamUrl("otro/EstacionesTerrestres/", "secreto")).toBeNull();
    expect(upstreamUrl("secreto/Listados/Provincias/", "secreto")).toBeNull();
    expect(upstreamUrl("secreto/EstacionesTerrestres/../../x", "secreto")).toBeNull();
    expect(upstreamUrl("EstacionesTerrestres/", undefined)).toBeNull();
  });
});
