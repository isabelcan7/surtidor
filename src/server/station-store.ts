import { promises as fs } from "node:fs";
import path from "node:path";
import { normalize, InvalidSourceError, type RawResponse, type Snapshot } from "@/lib/normalize";

export type DataSource = "official" | "daily" | "file";

export type DataStatus = {
  source: DataSource;
  sourceDate: string;
  fetchedAt: string;
  stale: boolean;
  upstreamError: string | null;
};

export type StoreConfig = {
  officialUrl: string;
  historyUrl: string | null;
  alertWebhookUrl: string | null;
  fallbackFile: string | null;
  snapshotPath: string | null;
  refreshMs: number;
  retryMs: number;
  staleAfterMs: number;
  timeoutMs: number;
  minStations: number;
};

type Entry = { snapshot: Snapshot; source: DataSource; fetchedAt: number };

export class DataUnavailableError extends Error {}

const minutes = (n: number) => n * 60_000;

const MITECO_BASE = "https://energia.serviciosmin.gob.es/ServiciosRestCarburantes/PreciosCarburantes";

const madridDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" });

export function recentDays(nowMs: number, count = 3): { iso: string; path: string }[] {
  return Array.from({ length: count }, (_, i) => {
    const iso = madridDay.format(new Date(nowMs - i * 86_400_000));
    const [y, m, d] = iso.split("-");
    return { iso, path: `${d}-${m}-${y}` };
  });
}

export const MIN_STATIONS_RATIO = 0.9;

export function minimumStations(floor: number, previousCount?: number): number {
  return Math.max(floor, Math.ceil((previousCount ?? 0) * MIN_STATIONS_RATIO));
}

export const SAME_COUNT_TOLERANCE = 0.02;

export function sameCount(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(a, b) * SAME_COUNT_TOLERANCE;
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): StoreConfig {
  const base = env.MITECO_BASE_URL || MITECO_BASE;
  const officialUrl = env.MITECO_API_URL || `${base}/EstacionesTerrestres/`;
  const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    officialUrl,
    historyUrl: env.MITECO_HISTORY_URL === "" ? null : (env.MITECO_HISTORY_URL ?? `${base}/EstacionesTerrestresHist/`),
    alertWebhookUrl: env.ALERT_WEBHOOK_URL || null,
    fallbackFile: env.FALLBACK_RAW_FILE || null,
    snapshotPath: env.SNAPSHOT_PATH === "" ? null : (env.SNAPSHOT_PATH ?? ".data/snapshot.json"),
    refreshMs: minutes(num(env.REFRESH_INTERVAL_MINUTES, 30)),
    retryMs: minutes(num(env.RETRY_AFTER_MINUTES, 5)),
    staleAfterMs: minutes(num(env.STALE_AFTER_MINUTES, 90)),
    timeoutMs: num(env.UPSTREAM_TIMEOUT_SECONDS, 90) * 1000,
    minStations: num(env.MIN_EXPECTED_STATIONS, 5000),
  };
}

export async function fetchSnapshot(
  url: string,
  { fetch: doFetch = fetch, timeoutMs }: { fetch?: typeof fetch; timeoutMs: number },
): Promise<Snapshot> {
  const res = await doFetch(url, {
    headers: { Accept: "application/json", "User-Agent": "surtidor/1.0 (+datos abiertos MITECO)" },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${new URL(url).host}`);
  let raw: RawResponse;
  try {
    raw = await res.json();
  } catch {
    throw new InvalidSourceError(`La respuesta de ${new URL(url).host} no es JSON`);
  }
  return normalize(raw);
}

const SOURCE_LABEL: Record<DataSource, string> = {
  official: "API oficial en tiempo real",
  daily: "histórico diario oficial",
  file: "copia guardada",
};

export function createStationStore(
  config: StoreConfig,
  deps: { fetch?: typeof fetch; now?: () => number } = {},
) {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  let current: Entry | null = null;
  let diskLoaded = false;
  let inflight: Promise<void> | null = null;
  let lastAttempt = -Infinity;
  let lastError: string | null = null;
  let lastAlert: string | null = null;
  const historyCounts = new Map<string, number>();

  async function readFallbackFile(file: string): Promise<Snapshot> {
    return check(normalize(JSON.parse((await fs.readFile(file, "utf8")).replace(/^\uFEFF/, ""))), "file", null);
  }

  async function historyCount(url: string): Promise<number> {
    const known = historyCounts.get(url);
    if (known !== undefined) return known;
    const count = (await fetchSnapshot(url, { fetch: doFetch, timeoutMs: config.timeoutMs })).stations.length;
    historyCounts.set(url, count);
    return count;
  }

  async function confirmedByHistory(count: number, url: string): Promise<boolean> {
    if (!config.historyUrl) return false;
    for (const day of recentDays(now())) {
      const historyUrl = `${config.historyUrl}${day.path}`;
      if (historyUrl === url) continue;
      try {
        return sameCount(await historyCount(historyUrl), count);
      } catch {
        continue;
      }
    }
    return false;
  }

  async function check(snapshot: Snapshot, source: DataSource, url: string | null): Promise<Snapshot> {
    const count = snapshot.stations.length;
    const minimum = minimumStations(config.minStations, current?.snapshot.stations.length);
    if (count >= minimum) return snapshot;
    if (count >= config.minStations) {
      if (url && (await confirmedByHistory(count, url))) return snapshot;
      void alertOnce(
        `Surtidor: se descarta una respuesta con ${count} estaciones (fuente: ${SOURCE_LABEL[source]}). Se esperaban al menos ${minimum} y el histórico diario no confirma la bajada.`,
      );
    }
    throw new InvalidSourceError(`Respuesta incompleta: ${count} estaciones (mínimo esperado ${minimum})`);
  }

  async function download(url: string, source: DataSource): Promise<Snapshot> {
    return check(await fetchSnapshot(url, { fetch: doFetch, timeoutMs: config.timeoutMs }), source, url);
  }

  async function alertOnce(text: string): Promise<void> {
    if (text === lastAlert) return;
    lastAlert = text;
    await notify(text);
  }

  async function notify(text: string): Promise<void> {
    console.info("[station-store]", text);
    if (!config.alertWebhookUrl) return;
    try {
      const res = await doFetch(config.alertWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      console.error("[station-store] No se pudo enviar el aviso:", (e as Error).message);
    }
  }

  async function readDisk(): Promise<Entry | null> {
    if (!config.snapshotPath) return null;
    try {
      return JSON.parse(await fs.readFile(config.snapshotPath, "utf8")) as Entry;
    } catch {
      return null;
    }
  }

  async function writeDisk(entry: Entry): Promise<void> {
    if (!config.snapshotPath) return;
    try {
      await fs.mkdir(path.dirname(config.snapshotPath), { recursive: true });
      const tmp = `${config.snapshotPath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(entry));
      await fs.rename(tmp, config.snapshotPath);
    } catch (e) {
      console.error("[station-store] No se pudo guardar el snapshot en disco:", e);
    }
  }

  function accept(snapshot: Snapshot, source: DataSource): boolean {
    if (current && Date.parse(snapshot.sourceDate) < Date.parse(current.snapshot.sourceDate)) return false;
    const previous = current?.source;
    current = { snapshot, source, fetchedAt: now() };
    if (previous && previous !== source) {
      void notify(`Surtidor: los precios pasan de ${SOURCE_LABEL[previous]} a ${SOURCE_LABEL[source]}.`);
    }
    void writeDisk(current);
    return true;
  }

  async function refreshFromHistory(baseUrl: string): Promise<void> {
    const currentDay = current && current.source !== "file" ? madridDay.format(new Date(current.snapshot.sourceDate)) : "";
    let historyError: string | null = null;
    for (const day of recentDays(now())) {
      if (day.iso <= currentDay) return;
      try {
        accept(await download(`${baseUrl}${day.path}`, "daily"), "daily");
        return;
      } catch (e) {
        historyError = `${day.path}: ${(e as Error).message}`;
      }
    }
    if (historyError) {
      lastError += ` · Histórico diario: ${historyError}`;
      console.error("[station-store] Histórico diario no disponible:", historyError);
    }
  }

  async function refresh(): Promise<void> {
    lastAttempt = now();
    try {
      accept(await download(config.officialUrl, "official"), "official");
      lastError = null;
      return;
    } catch (e) {
      lastError = `API oficial: ${(e as Error).message}`;
      console.error("[station-store]", lastError);
    }
    if (config.historyUrl) await refreshFromHistory(config.historyUrl);
    if (config.fallbackFile && !current) {
      try {
        accept(await readFallbackFile(config.fallbackFile), "file");
      } catch (e) {
        lastError += ` · Fichero de respaldo: ${(e as Error).message}`;
        console.error("[station-store] No se pudo usar el fichero de respaldo:", (e as Error).message);
      }
    }
  }

  function isDue(): boolean {
    const wait = lastError ? config.retryMs : config.refreshMs;
    if (now() - lastAttempt < wait) return false;
    if (!current || current.source !== "official") return true;
    return now() - current.fetchedAt >= config.refreshMs;
  }

  async function get(): Promise<{ snapshot: Snapshot; status: DataStatus }> {
    if (!diskLoaded) {
      diskLoaded = true;
      const stored = await readDisk();
      if (stored && stored.snapshot.stations.length >= config.minStations) current = stored;
    }
    if (isDue() && !inflight) {
      inflight = refresh().finally(() => {
        inflight = null;
      });
    }
    if (!current && inflight) await inflight;
    if (!current) throw new DataUnavailableError(lastError ?? "Sin datos disponibles");
    const age = now() - Date.parse(current.snapshot.sourceDate);
    return {
      snapshot: current.snapshot,
      status: {
        source: current.source,
        sourceDate: current.snapshot.sourceDate,
        fetchedAt: new Date(current.fetchedAt).toISOString(),
        stale: current.source !== "official" || age > config.staleAfterMs,
        upstreamError: lastError,
      },
    };
  }

  return { get, waitForRefresh: () => inflight ?? Promise.resolve() };
}

const globalStore = globalThis as unknown as { __stationStore?: ReturnType<typeof createStationStore> };

export const stationStore = (globalStore.__stationStore ??= createStationStore(configFromEnv()));
