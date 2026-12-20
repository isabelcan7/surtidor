import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { gunzip as gunzipCb, gzip as gzipCb } from "node:zlib";
import {
  daysBetween,
  type HistoryPoint,
  type LastChange,
  samePrices,
  UNCHANGED_WARNING_DAYS,
} from "@/lib/history";
import type { Station } from "@/lib/normalize";
import { configFromEnv, fetchSnapshot, minimumStations, recentDays, sameCount } from "./station-store";

export type HistoryConfig = {
  historyUrl: string | null;
  dir: string | null;
  days: number;
  timeoutMs: number;
  minStations: number;
  delayMs: number;
  checkEveryMs: number;
};

type PricedStation = Pick<Station, "id" | "prices">;

type DayPrices = Record<string, Record<string, number>>;

const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json(\.gz)?$/;
const gzip = promisify(gzipCb);
const gunzip = promisify(gunzipCb);

export function historyConfigFromEnv(env: NodeJS.ProcessEnv = process.env): HistoryConfig {
  const store = configFromEnv(env);
  const days = Number(env.PRICE_HISTORY_DAYS ?? 30);
  return {
    historyUrl: store.historyUrl,
    dir: env.PRICE_HISTORY_DIR === "" ? null : (env.PRICE_HISTORY_DIR ?? ".data/history"),
    days: Number.isFinite(days) ? Math.max(0, Math.min(days, 90)) : 30,
    timeoutMs: store.timeoutMs,
    minStations: store.minStations,
    delayMs: 2000,
    checkEveryMs: 60 * 60_000,
  };
}

export function createPriceHistory(
  config: HistoryConfig,
  deps: { fetch?: typeof fetch; now?: () => number; sleep?: (ms: number) => Promise<void> } = {},
) {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const days = new Map<string, DayPrices>();
  const downloadedCounts = new Map<string, number>();
  let loading: Promise<void> | null = null;
  let inflight: Promise<void> | null = null;
  let lastRun = -Infinity;
  let version = 0;
  let changesCache: { key: string; stations: PricedStation[]; result: Promise<Map<string, LastChange>> } | null = null;
  const enabled = Boolean(config.historyUrl) && config.days > 0;

  function load(): Promise<void> {
    loading ??= (async () => {
      if (!config.dir) return;
      const files = await fs.readdir(config.dir).catch(() => [] as string[]);
      const wanted = new Set(keptDays().map((d) => d.iso));
      for (const file of files) {
        const [, iso, gz] = DAY_FILE.exec(file) ?? [];
        if (!iso || (gz && !wanted.has(iso))) continue;
        try {
          const raw = await fs.readFile(path.join(config.dir, file));
          const data: DayPrices = JSON.parse((gz ? await gunzip(raw) : raw).toString("utf8"));
          if (!gz && (await save(iso, data))) await fs.rm(path.join(config.dir, file));
          if (!wanted.has(iso)) continue;
          days.set(iso, data);
          version++;
        } catch (e) {
          console.error("[price-history] Fichero ilegible:", file, (e as Error).message);
        }
      }
    })();
    return loading;
  }

  async function save(iso: string, data: DayPrices): Promise<boolean> {
    if (!config.dir) return false;
    try {
      await fs.mkdir(config.dir, { recursive: true });
      const file = path.join(config.dir, `${iso}.json.gz`);
      await fs.writeFile(`${file}.tmp`, await gzip(JSON.stringify(data)));
      await fs.rename(`${file}.tmp`, file);
      return true;
    } catch (e) {
      console.error("[price-history] No se pudo guardar", iso, (e as Error).message);
      return false;
    }
  }

  function keptDays() {
    return recentDays(now() - 86_400_000, config.days);
  }

  function forget(keep: Set<string>): void {
    for (const iso of [...days.keys()]) {
      if (keep.has(iso)) continue;
      days.delete(iso);
      version++;
    }
  }

  async function sync(): Promise<void> {
    await load();
    const wanted = keptDays();
    forget(new Set(wanted.map((d) => d.iso)));
    for (const day of wanted) {
      if (days.has(day.iso)) continue;
      try {
        const snapshot = await fetchSnapshot(`${config.historyUrl}${day.path}`, {
          fetch: deps.fetch,
          timeoutMs: config.timeoutMs,
        });
        const count = snapshot.stations.length;
        downloadedCounts.set(day.path, count);
        const latest = [...days.keys()].sort().at(-1);
        const minimum = minimumStations(config.minStations, latest ? Object.keys(days.get(latest)!).length : undefined);
        if (count < minimum && !(count >= config.minStations && (await confirmedByPreviousDay(day.iso, count)))) {
          throw new Error(`incompleto: ${count} estaciones (mínimo ${minimum})`);
        }
        const data: DayPrices = {};
        for (const s of snapshot.stations) if (Object.keys(s.prices).length > 0) data[s.id] = s.prices;
        days.set(day.iso, data);
        version++;
        await save(day.iso, data);
        await sleep(config.delayMs);
      } catch (e) {
        console.error(`[price-history] ${day.path}:`, (e as Error).message);
      }
    }
  }

  async function confirmedByPreviousDay(iso: string, count: number): Promise<boolean> {
    const previous = recentDays(Date.parse(`${iso}T12:00:00Z`), 2)[1];
    let previousCount = downloadedCounts.get(previous.path);
    if (previousCount === undefined) {
      try {
        const snapshot = await fetchSnapshot(`${config.historyUrl}${previous.path}`, {
          fetch: deps.fetch,
          timeoutMs: config.timeoutMs,
        });
        previousCount = snapshot.stations.length;
        downloadedCounts.set(previous.path, previousCount);
      } catch {
        return false;
      }
    }
    return sameCount(previousCount, count);
  }

  function ensure(): void {
    if (!enabled || inflight || now() - lastRun < config.checkEveryMs) return;
    lastRun = now();
    inflight = sync()
      .catch((e) => console.error("[price-history]", e))
      .finally(() => {
        inflight = null;
      });
  }

  async function forStation(id: string): Promise<HistoryPoint[]> {
    await load();
    return [...days.entries()]
      .filter(([, data]) => data[id])
      .map(([date, data]) => ({ date, prices: data[id] }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  async function readDay(iso: string): Promise<DayPrices | null> {
    if (!config.dir) return null;
    try {
      return JSON.parse((await gunzip(await fs.readFile(path.join(config.dir, `${iso}.json.gz`)))).toString("utf8"));
    } catch (e) {
      console.error("[price-history] Fichero ilegible:", iso, (e as Error).message);
      return null;
    }
  }

  async function archivedBefore(iso: string): Promise<string[]> {
    if (!config.dir) return [];
    const files = await fs.readdir(config.dir).catch(() => [] as string[]);
    return files
      .map((f) => DAY_FILE.exec(f))
      .filter((m): m is RegExpExecArray => Boolean(m?.[2]) && m![1] < iso)
      .map((m) => m[1])
      .sort()
      .reverse();
  }

  async function traceChanges(stations: PricedStation[], today: string): Promise<Map<string, LastChange>> {
    const result = new Map<string, LastChange>();
    const open = new Map<string, Record<string, number>>();
    for (const s of stations) if (Object.keys(s.prices).length) open.set(s.id, s.prices);
    const visit = (date: string, data: DayPrices) => {
      for (const [id, prices] of open) {
        const day = data[id];
        if (!day) continue;
        if (samePrices(prices, day)) {
          result.set(id, { date, atLeast: true });
        } else {
          result.set(id, { date: result.get(id)?.date ?? today, atLeast: false });
          open.delete(id);
        }
      }
    };
    const loaded = [...days.keys()].sort().reverse();
    for (const date of loaded) visit(date, days.get(date)!);
    for (const date of await archivedBefore(loaded.at(-1) ?? today)) {
      if (!open.size) break;
      const data = await readDay(date);
      if (data) visit(date, data);
    }
    return result;
  }

  async function lastChanges(stations: PricedStation[], today: string): Promise<Map<string, LastChange>> {
    await load();
    const key = `${today}|${version}`;
    if (changesCache?.key !== key || changesCache.stations !== stations) {
      changesCache = { key, stations, result: traceChanges(stations, today) };
    }
    return changesCache.result;
  }

  async function unchanged(stations: PricedStation[], today: string): Promise<Record<string, number>> {
    const result: Record<string, number> = {};
    for (const [id, change] of await lastChanges(stations, today)) {
      const count = daysBetween(change.date, today);
      if (count >= UNCHANGED_WARNING_DAYS) result[id] = count;
    }
    return result;
  }

  async function day(iso: string): Promise<DayPrices | undefined> {
    await load();
    return days.get(iso);
  }

  async function summary(): Promise<{ enabled: boolean; days: number; oldest: string | null; newest: string | null }> {
    await load();
    const dates = [...days.keys()].sort();
    return { enabled, days: dates.length, oldest: dates[0] ?? null, newest: dates.at(-1) ?? null };
  }

  return { ensure, forStation, lastChanges, unchanged, day, summary, waitForSync: () => inflight ?? Promise.resolve() };
}

const globalHistory = globalThis as unknown as { __priceHistory?: ReturnType<typeof createPriceHistory> };

export const priceHistory = (globalHistory.__priceHistory ??= createPriceHistory(historyConfigFromEnv()));
