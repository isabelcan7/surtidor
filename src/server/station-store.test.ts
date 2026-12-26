import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import sample from "@/lib/__fixtures__/estaciones-terrestres.real-sample.json";
import { configFromEnv, createStationStore, DataUnavailableError, recentDays, type StoreConfig } from "./station-store";

const OFFICIAL = "https://official.test/EstacionesTerrestres/";
const HISTORY = "https://official.test/EstacionesTerrestresHist/";
const SOURCE_TIME = Date.parse("2026-11-25T20:19:49Z");

function config(overrides: Partial<StoreConfig> = {}): StoreConfig {
  return {
    officialUrl: OFFICIAL,
    historyUrl: null,
    alertWebhookUrl: null,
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
  it("downloads again on every scheduled run, even if a run starts a bit early", async () => {
    const { refreshMs } = configFromEnv({} as NodeJS.ProcessEnv);
    const fetch = vi.fn(async () => json(sample));
    const c = clock();
    const store = createStationStore(config({ refreshMs }), { fetch, now: c.now });

    await store.get();
    c.advance(29 * 60_000);
    await store.get();
    await store.waitForRefresh();

    expect(fetch).toHaveBeenCalledTimes(2);
  });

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

  it("uses the current fuel names when it restores an older snapshot", async () => {
    const snapshotPath = path.join(mkdtempSync(path.join(tmpdir(), "surtidor-")), "snapshot.json");
    const c = clock();
    const first = createStationStore(config({ snapshotPath }), { fetch: vi.fn(async () => json(sample)), now: c.now });
    await first.get();
    await vi.waitFor(() => expect(readFileSync(snapshotPath, "utf8")).toContain('"label":"Gasolina 95 E5"'));
    writeFileSync(snapshotPath, readFileSync(snapshotPath, "utf8").replace('"label":"Gasolina 95 E5"', '"label":"Nombre antiguo"'));
    expect(readFileSync(snapshotPath, "utf8")).toContain("Nombre antiguo");

    const { snapshot } = await createStationStore(config({ snapshotPath }), { fetch: vi.fn(), now: c.now }).get();

    expect(snapshot.fuels.find((f) => f.id === "g95e5")?.label).toBe("Gasolina 95 E5");
  });

  it("falls back to the newest published daily history when the live endpoint is empty", async () => {
    const c = clock(Date.parse("2026-12-18T14:00:00Z"));
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === OFFICIAL) return json({ ...sample, Fecha: "18/12/2026 14:59:20", ListaEESSPrecio: [] });
      if (url === `${HISTORY}18-12-2026`) return new Response("Bad Request", { status: 400 });
      if (url === `${HISTORY}17-12-2026`) return json(withDate("17/12/2026 0:00:00"));
      throw new Error(`unexpected ${url}`);
    });
    const store = createStationStore(config({ historyUrl: HISTORY, minStations: 5 }), { fetch, now: c.now });

    const { snapshot, status } = await store.get();

    expect(snapshot.stations).toHaveLength(sample.ListaEESSPrecio.length);
    expect(status).toMatchObject({ source: "daily", stale: true, sourceDate: "2026-12-16T23:00:00.000Z" });
    expect(status.upstreamError).toMatch(/incompleta: 0 estaciones/);
  });

  it("does not download a daily history it already has", async () => {
    const c = clock(Date.parse("2026-12-18T14:00:00Z"));
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === `${HISTORY}17-12-2026`) return json(withDate("17/12/2026 0:00:00"));
      return new Response("", { status: url === OFFICIAL ? 503 : 400 });
    });
    const store = createStationStore(config({ historyUrl: HISTORY }), { fetch, now: c.now });
    await store.get();
    fetch.mockClear();

    c.advance(6 * 60_000);
    await store.get();
    await store.waitForRefresh();

    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([OFFICIAL, `${HISTORY}18-12-2026`]);
  });

  it("goes back to live data as soon as the live endpoint works again", async () => {
    const c = clock(Date.parse("2026-12-18T14:00:00Z"));
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === `${HISTORY}17-12-2026`) return json(withDate("17/12/2026 0:00:00"));
      return new Response("", { status: url === OFFICIAL ? 503 : 400 });
    });
    const store = createStationStore(config({ historyUrl: HISTORY }), { fetch, now: c.now });
    await store.get();

    fetch.mockImplementation(async () => json(withDate("18/12/2026 15:30:00")));
    c.advance(6 * 60_000);
    await store.get();
    await store.waitForRefresh();

    expect((await store.get()).status).toMatchObject({ source: "official", upstreamError: null });
  });

  it("builds daily history paths in Madrid time", () => {
    expect(recentDays(Date.parse("2026-12-17T23:30:00Z"), 2)).toEqual([
      { iso: "2026-12-18", path: "18-12-2026" },
      { iso: "2026-12-17", path: "17-12-2026" },
    ]);
  });

  it("posts an alert when the data source changes, only if a webhook is configured", async () => {
    const WEBHOOK = "https://hooks.test/alert";
    const c = clock(Date.parse("2026-12-18T14:00:00Z"));
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = String(input);
      if (url === `${HISTORY}17-12-2026`) return json(withDate("17/12/2026 0:00:00"));
      if (url === WEBHOOK) return new Response("ok");
      return new Response("", { status: url === OFFICIAL ? 503 : 400 });
    });
    const store = createStationStore(config({ historyUrl: HISTORY, alertWebhookUrl: WEBHOOK }), { fetch, now: c.now });
    await store.get();
    expect(fetch.mock.calls.some(([url]) => String(url) === WEBHOOK)).toBe(false);

    fetch.mockImplementation(async (input) =>
      String(input) === WEBHOOK ? new Response("ok") : json(withDate("18/12/2026 15:30:00")),
    );
    c.advance(6 * 60_000);
    await store.get();
    await store.waitForRefresh();

    const alert = fetch.mock.calls.find(([url]) => String(url) === WEBHOOK);
    expect(alert?.[1]).toMatchObject({ method: "POST" });
    expect(JSON.parse(String(alert?.[1]?.body)).text).toMatch(/histórico diario oficial a API oficial en tiempo real/);

    const quiet = vi.fn(async (input: RequestInfo | URL) =>
      String(input) === `${HISTORY}17-12-2026` ? json(withDate("17/12/2026 0:00:00")) : new Response("", { status: 400 }),
    );
    const noWebhook = createStationStore(config({ historyUrl: HISTORY }), { fetch: quiet, now: clock(Date.parse("2026-12-18T14:00:00Z")).now });
    await noWebhook.get();
    expect(quiet.mock.calls.every(([url]) => String(url).startsWith("https://official.test/"))).toBe(true);
  });

  it("ignores a stored snapshot with fewer stations than the minimum and refreshes instead", async () => {
    const snapshotPath = path.join(mkdtempSync(path.join(tmpdir(), "surtidor-")), "snapshot.json");
    const partial = createStationStore(config({ snapshotPath }), { fetch: vi.fn(async () => json(sample)), now: clock().now });
    await partial.get();
    await new Promise((r) => setTimeout(r, 50));

    const strict = createStationStore(config({ snapshotPath, minStations: 1000 }), {
      fetch: vi.fn(async () => new Response("", { status: 503 })),
      now: clock().now,
    });
    await expect(strict.get()).rejects.toThrow(DataUnavailableError);
  });

  it("rejects a response with far fewer stations than the data it already has and keeps that data", async () => {
    const fetch = vi.fn(async () => json(sample));
    const c = clock();
    const store = createStationStore(config(), { fetch, now: c.now });
    await store.get();

    const half = { ...withDate("25/11/2026 22:00:00"), ListaEESSPrecio: sample.ListaEESSPrecio.slice(0, 8) };
    fetch.mockImplementation(async () => json(half));
    c.advance(31 * 60_000);
    await store.get();
    await store.waitForRefresh();

    const { snapshot, status } = await store.get();
    expect(snapshot.stations).toHaveLength(sample.ListaEESSPrecio.length);
    expect(status.upstreamError).toMatch(/incompleta: 8 estaciones \(mínimo esperado 15\)/);
  });

  it("accepts a smaller response when the daily history confirms the drop", async () => {
    const half = (fecha: string) => ({ ...withDate(fecha), ListaEESSPrecio: sample.ListaEESSPrecio.slice(0, 8) });
    const fetch = vi.fn(async (input: RequestInfo | URL) => json(String(input) === OFFICIAL ? sample : half("24/11/2026 0:00:00")));
    const c = clock();
    const store = createStationStore(config({ historyUrl: HISTORY }), { fetch, now: c.now });
    await store.get();

    fetch.mockImplementation(async (input: RequestInfo | URL) =>
      json(String(input) === OFFICIAL ? half("25/11/2026 22:00:00") : half("24/11/2026 0:00:00")),
    );
    c.advance(31 * 60_000);
    await store.get();
    await store.waitForRefresh();

    const { snapshot, status } = await store.get();
    expect(snapshot.stations).toHaveLength(8);
    expect(status).toMatchObject({ source: "official", upstreamError: null });
  });

  it("sends one alert when it discards a smaller response the history does not confirm", async () => {
    const webhook = "https://hooks.test/alert";
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) =>
      String(input) === webhook ? new Response("ok") : String(input) === OFFICIAL ? json(sample) : new Response("", { status: 400 }),
    );
    const c = clock();
    const store = createStationStore(config({ historyUrl: HISTORY, alertWebhookUrl: webhook }), { fetch, now: c.now });
    await store.get();

    const half = { ...withDate("25/11/2026 22:00:00"), ListaEESSPrecio: sample.ListaEESSPrecio.slice(0, 8) };
    fetch.mockImplementation(async (input) =>
      String(input) === webhook ? new Response("ok") : String(input) === OFFICIAL ? json(half) : new Response("", { status: 400 }),
    );
    for (let i = 0; i < 2; i++) {
      c.advance(31 * 60_000);
      await store.get();
      await store.waitForRefresh();
    }

    const alerts = fetch.mock.calls.filter(([input]) => String(input) === webhook);
    expect(alerts).toHaveLength(1);
    expect(JSON.parse(String(alerts[0][1]?.body)).text).toMatch(/descarta una respuesta con 8 estaciones/);
  });
});
