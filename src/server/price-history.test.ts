import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import sample from "@/lib/__fixtures__/estaciones-terrestres.real-sample.json";
import { createPriceHistory, type HistoryConfig } from "./price-history";

const HISTORY = "https://official.test/EstacionesTerrestresHist/";
const NOW = Date.parse("2026-12-18T14:00:00Z");

function config(overrides: Partial<HistoryConfig> = {}): HistoryConfig {
  return {
    historyUrl: HISTORY,
    dir: mkdtempSync(path.join(tmpdir(), "surtidor-history-")),
    days: 3,
    timeoutMs: 1000,
    minStations: 1,
    delayMs: 0,
    checkEveryMs: 60 * 60_000,
    ...overrides,
  };
}

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const day = (fecha: string, g95: string) => ({
  ...sample,
  Fecha: fecha,
  ListaEESSPrecio: sample.ListaEESSPrecio.map((s) => (s.IDEESS === "4520" ? { ...s, "Precio Gasolina 95 E5": g95 } : s)),
});
const sleep = async () => {};

describe("price history", () => {
  it("downloads the missing days up to yesterday, skips unpublished ones and serves a station's series", async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("17-12-2026")) return json(day("17/12/2026 0:00:00", "1,449"));
      if (url.endsWith("16-12-2026")) return new Response("Bad Request", { status: 400 });
      if (url.endsWith("15-12-2026")) return json(day("15/12/2026 0:00:00", "1,469"));
      throw new Error(`unexpected ${url}`);
    });
    const history = createPriceHistory(config(), { fetch, now: () => NOW, sleep });

    history.ensure();
    await history.waitForSync();

    expect(fetch).toHaveBeenCalledTimes(3);
    const points = await history.forStation("4520");
    expect(points.map((p) => [p.date, p.prices.g95e5])).toEqual([
      ["2026-12-15", 1.469],
      ["2026-12-17", 1.449],
    ]);
    expect(await history.forStation("no-existe")).toEqual([]);
  });

  it("keeps days on disk across restarts, only downloads what is missing and checks at most once an hour", async () => {
    const c = config();
    const first = createPriceHistory(c, {
      fetch: vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith("16-12-2026") ? new Response("", { status: 400 }) : json(day("17/12/2026 0:00:00", "1,449")),
      ),
      now: () => NOW,
      sleep,
    });
    first.ensure();
    await first.waitForSync();

    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response("", { status: 400 }));
    let t = NOW;
    const restarted = createPriceHistory(c, { fetch, now: () => t, sleep });
    restarted.ensure();
    await restarted.waitForSync();
    restarted.ensure();
    await restarted.waitForSync();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(fetch.mock.calls[0][0])).toMatch(/16-12-2026$/);
    expect((await restarted.summary()).days).toBe(2);

    t += 61 * 60_000;
    restarted.ensure();
    await restarted.waitForSync();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps old days on disk but only loads the window", async () => {
    const c = config({ days: 2 });
    writeFileSync(path.join(c.dir!, "2026-11-01.json"), JSON.stringify({ "4520": { g95e5: 1.6 } }));
    const history = createPriceHistory(c, {
      fetch: vi.fn(async () => new Response("", { status: 400 })),
      now: () => NOW,
      sleep,
    });
    history.ensure();
    await history.waitForSync();

    expect(readdirSync(c.dir!)).toEqual(["2026-11-01.json.gz"]);
    expect((await history.summary()).days).toBe(0);
    expect(await history.forStation("4520")).toEqual([]);
  });

  it("stores days compressed and converts the old uncompressed ones", async () => {
    const c = config();
    writeFileSync(path.join(c.dir!, "2026-12-15.json"), JSON.stringify({ "4520": { g95e5: 1.5 } }));
    const fetch = vi.fn(async (input: RequestInfo | URL) =>
      String(input).endsWith("17-12-2026") ? json(day("17/12/2026 0:00:00", "1,449")) : new Response("", { status: 400 }),
    );
    const history = createPriceHistory(c, { fetch, now: () => NOW, sleep });
    history.ensure();
    await history.waitForSync();

    expect(readdirSync(c.dir!).sort()).toEqual(["2026-12-15.json.gz", "2026-12-17.json.gz"]);
    const restarted = createPriceHistory(c, { fetch: vi.fn(), now: () => NOW, sleep });
    expect((await restarted.forStation("4520")).map((p) => [p.date, p.prices.g95e5])).toEqual([
      ["2026-12-15", 1.5],
      ["2026-12-17", 1.449],
    ]);
  });

  it("finds the last price change in the archive beyond the loaded days", async () => {
    const c = config({ days: 2 });
    const write = (iso: string, data: unknown) =>
      writeFileSync(path.join(c.dir!, `${iso}.json.gz`), gzipSync(JSON.stringify(data)));
    write("2026-11-01", { a: { g95e5: 1.5 }, b: { g95e5: 1.6 } });
    write("2026-11-20", { a: { g95e5: 1.45 }, b: { g95e5: 1.6 } });
    write("2026-12-16", { a: { g95e5: 1.45 }, b: { g95e5: 1.6 }, c: { g95e5: 1.7 } });
    write("2026-12-17", { a: { g95e5: 1.45 }, b: { g95e5: 1.6 }, c: { g95e5: 1.7 } });
    const history = createPriceHistory(c, { fetch: vi.fn(), now: () => NOW, sleep });
    const stations = [
      { id: "a", prices: { g95e5: 1.45 } },
      { id: "b", prices: { g95e5: 1.6 } },
      { id: "c", prices: { g95e5: 1.65 } },
      { id: "d", prices: { g95e5: 1.5 } },
    ];

    expect(Object.fromEntries(await history.lastChanges(stations, "2026-12-18"))).toEqual({
      a: { date: "2026-11-20", atLeast: false },
      b: { date: "2026-11-01", atLeast: true },
      c: { date: "2026-12-18", atLeast: false },
    });
    expect(await history.unchanged(stations, "2026-12-18")).toEqual({ a: 28, b: 47 });
  });

  it("lists the stations whose prices have not changed in a week or more", async () => {
    const c = config({ days: 10 });
    for (const [iso, price] of [["2026-12-08", 1.5], ["2026-12-09", 1.45], ["2026-12-10", 1.45], ["2026-12-17", 1.45]] as const) {
      writeFileSync(path.join(c.dir!, `${iso}.json`), JSON.stringify({ a: { g95e5: price }, b: { g95e5: 1.6 } }));
    }
    const history = createPriceHistory(c, { fetch: vi.fn(), now: () => NOW, sleep });
    const stations = [
      { id: "a", prices: { g95e5: 1.45 } },
      { id: "b", prices: { g95e5: 1.59 } },
    ];

    expect(await history.unchanged(stations, "2026-12-18")).toEqual({ a: 9 });
  });

  const partialDay = (fecha: string) => {
    const full = day(fecha, "1,459");
    return { ...full, ListaEESSPrecio: full.ListaEESSPrecio.slice(0, 8) };
  };

  it("does not store a day with far fewer stations than the latest stored day unless the day before agrees", async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("17-12-2026")) return json(day("17/12/2026 0:00:00", "1,449"));
      if (url.endsWith("16-12-2026")) return json(partialDay("16/12/2026 0:00:00"));
      return new Response("", { status: 400 });
    });
    const history = createPriceHistory(config(), { fetch, now: () => NOW, sleep });

    history.ensure();
    await history.waitForSync();

    expect((await history.summary()).days).toBe(1);
  });

  it("stores a smaller day when the day before has the same number of stations", async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("17-12-2026")) return json(day("17/12/2026 0:00:00", "1,449"));
      return json(partialDay(`${url.slice(-10).replace(/-/g, "/")} 0:00:00`));
    });
    const history = createPriceHistory(config(), { fetch, now: () => NOW, sleep });

    history.ensure();
    await history.waitForSync();

    expect((await history.summary()).days).toBe(3);
  });

  it("does nothing when disabled", async () => {
    const fetch = vi.fn();
    const history = createPriceHistory(config({ days: 0 }), { fetch, now: () => NOW, sleep });
    history.ensure();
    await history.waitForSync();
    expect(fetch).not.toHaveBeenCalled();
  });
});
