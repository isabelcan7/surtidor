import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import sample from "@/lib/__fixtures__/estaciones-terrestres.real-sample.json";
import { createStationStore, DataUnavailableError, type StoreConfig } from "./station-store";

const OFFICIAL = "https://official.test/EstacionesTerrestres/";
const SOURCE_TIME = Date.parse("2026-11-25T20:19:49Z");

function config(overrides: Partial<StoreConfig> = {}): StoreConfig {
  return {
    officialUrl: OFFICIAL,
    fallbackFile: null,
    snapshotPath: null,
    refreshMs: 30 * 60_000,
    retryMs: 5 * 60_000,
    staleAfterMs: 90 * 60_000,
    timeoutMs: 1000,
    minStations: 1,
    ...overrides,
  };
}

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const withDate = (fecha: string) => ({ ...sample, Fecha: fecha });

function clock(start = SOURCE_TIME + 60_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("station store", () => {
  it("downloads and normalizes the official data on first request", async () => {
    const fetch = vi.fn(async () => json(sample));
    const store = createStationStore(config(), { fetch, now: clock().now });

    const { snapshot, status } = await store.get();

    expect(fetch).toHaveBeenCalledWith(OFFICIAL, expect.objectContaining({ headers: expect.any(Object) }));
    expect(snapshot.stations).toHaveLength(sample.ListaEESSPrecio.length);
    expect(status).toMatchObject({ source: "official", stale: false, upstreamError: null });
  });

  it("serves from memory without calling the API again until the refresh interval passes", async () => {
    const fetch = vi.fn(async () => json(sample));
    const c = clock();
    const store = createStationStore(config(), { fetch, now: c.now });

    await store.get();
    c.advance(10 * 60_000);
    await store.get();
    expect(fetch).toHaveBeenCalledTimes(1);

    c.advance(21 * 60_000);
    await store.get();
    await store.waitForRefresh();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("deduplicates concurrent first requests into a single upstream call", async () => {
    const fetch = vi.fn(async () => json(sample));
    const store = createStationStore(config(), { fetch, now: clock().now });
    await Promise.all([store.get(), store.get(), store.get()]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps the last valid data when the API fails and marks it stale once old", async () => {
    const fetch = vi.fn(async () => json(sample));
    const c = clock();
    const store = createStationStore(config(), { fetch, now: c.now });
    await store.get();

    fetch.mockImplementation(async () => new Response("Service Unavailable", { status: 503 }));
    c.advance(2 * 60 * 60_000);
    await store.get();
    await store.waitForRefresh();
    const { snapshot, status } = await store.get();

    expect(snapshot.stations.length).toBeGreaterThan(0);
    expect(status.stale).toBe(true);
    expect(status.upstreamError).toContain("HTTP 503");
  });

  it("waits the retry interval before hitting a failing API again", async () => {
    const fetch = vi.fn(async () => json(sample));
    const c = clock();
    const store = createStationStore(config(), { fetch, now: c.now });
    await store.get();
    fetch.mockImplementation(async () => new Response("", { status: 503 }));

    c.advance(31 * 60_000);
    await store.get();
    await store.waitForRefresh();
    c.advance(60_000);
    await store.get();
    expect(fetch).toHaveBeenCalledTimes(2);

    c.advance(5 * 60_000);
    await store.get();
    await store.waitForRefresh();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("throws a clear error when there is no data at all", async () => {
    const fetch = vi.fn(async () => new Response("", { status: 503 }));
    const store = createStationStore(config(), { fetch, now: clock().now });
    await expect(store.get()).rejects.toThrow(DataUnavailableError);
  });

  it("uses the fallback file only when there is no data at all, and always marks it stale", async () => {
    const fallbackFile = path.join(mkdtempSync(path.join(tmpdir(), "surtidor-")), "EstacionesTerrestres.json");
    writeFileSync(fallbackFile, "\uFEFF" + JSON.stringify(sample));
    const fetch = vi.fn(async () => new Response("", { status: 503 }));
    const store = createStationStore(config({ fallbackFile }), { fetch, now: clock().now });

    const { snapshot, status } = await store.get();

    expect(snapshot.stations).toHaveLength(sample.ListaEESSPrecio.length);
    expect(status).toMatchObject({ source: "file", stale: true });
    expect(status.upstreamError).toContain("API oficial");
  });

  it("reports a broken fallback file without inventing data", async () => {
    const store = createStationStore(config({ fallbackFile: "/no/existe.json" }), {
      fetch: vi.fn(async () => new Response("", { status: 503 })),
      now: clock().now,
    });
    await expect(store.get()).rejects.toThrow(/Fichero de respaldo/);
  });

  it("rejects malformed, failed or incomplete responses", async () => {
    const cases = [
      new Response("<html>", { status: 200 }),
      json({ ...sample, ResultadoConsulta: "ERROR" }),
      json({ ...sample, Fecha: "" }),
    ];
    for (const response of cases) {
      const store = createStationStore(config(), { fetch: vi.fn(async () => response), now: clock().now });
      await expect(store.get()).rejects.toThrow(DataUnavailableError);
    }
    const strict = createStationStore(config({ minStations: 1000 }), {
      fetch: vi.fn(async () => json(sample)),
      now: clock().now,
    });
    await expect(strict.get()).rejects.toThrow(/incompleta/);
  });

  it("never replaces newer data with an older snapshot", async () => {
    const fetch = vi.fn(async () => json(withDate("25/11/2026 21:19:49")));
    const c = clock();
    const store = createStationStore(config(), { fetch, now: c.now });
    await store.get();

    fetch.mockImplementation(async () => json(withDate("20/11/2026 10:00:00")));
    c.advance(31 * 60_000);
    await store.get();
    await store.waitForRefresh();

    expect((await store.get()).status.sourceDate).toBe("2026-11-25T20:19:49.000Z");
  });

  it("persists the snapshot to disk and restores it after a restart while the API is down", async () => {
    const snapshotPath = path.join(mkdtempSync(path.join(tmpdir(), "surtidor-")), "snapshot.json");
    const first = createStationStore(config({ snapshotPath }), { fetch: vi.fn(async () => json(sample)), now: clock().now });
    await first.get();
    await new Promise((r) => setTimeout(r, 50));

    const down = vi.fn(async () => new Response("", { status: 503 }));
    const restarted = createStationStore(config({ snapshotPath }), { fetch: down, now: clock().now });
    const { snapshot, status } = await restarted.get();

    expect(snapshot.stations).toHaveLength(sample.ListaEESSPrecio.length);
    expect(status.source).toBe("official");
  });
});
