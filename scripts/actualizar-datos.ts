import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StationsPayload } from "@/components/explorer/types";
import { chainCandidates } from "@/lib/brands";
import { isoDayInMadrid } from "@/lib/history";
import { createPriceHistory, historyConfigFromEnv } from "@/server/price-history";
import { configFromEnv, createStationStore } from "@/server/station-store";
import { DATA_DIR } from "@/server/seo";

async function main() {
  const store = createStationStore(configFromEnv());
  await store.get().catch(() => null);
  await store.waitForRefresh();
  const { snapshot, status } = await store.get();

  const history = createPriceHistory(historyConfigFromEnv());
  history.ensure();
  await history.waitForSync();
  const today = isoDayInMadrid(status.sourceDate);
  const [changes, unchanged, summary] = await Promise.all([
    history.lastChanges(snapshot.stations, today),
    history.unchanged(snapshot.stations, today),
    history.summary(),
  ]);

  await rm(DATA_DIR, { recursive: true, force: true });
  await mkdir(path.join(DATA_DIR, "historial"), { recursive: true });
  const payload: StationsPayload = {
    status,
    fuels: snapshot.fuels,
    quality: snapshot.quality,
    stations: snapshot.stations,
    unchanged,
  };
  await writeFile(path.join(DATA_DIR, "estaciones.json"), JSON.stringify(payload));
  for (const s of snapshot.stations) {
    const body = { points: await history.forStation(s.id), collectedDays: summary.days, lastChange: changes.get(s.id) ?? null };
    await writeFile(path.join(DATA_DIR, "historial", `${s.id}.json`), JSON.stringify(body));
  }

  console.info(
    `${snapshot.stations.length} gasolineras · fuente ${status.source} · precios de ${status.sourceDate} · ${summary.days} días de histórico`,
  );
  if (status.stale) console.log(`::warning::Precios desactualizados. ${status.upstreamError ?? ""}`);
  const candidates = chainCandidates(snapshot.stations.map((s) => s.brand));
  if (candidates.length) {
    console.log(
      `::notice::Posibles cadenas sin revisar en src/lib/brands.ts: ${candidates.map((c) => `${c.name} (${c.stations})`).join(", ")}`,
    );
  }
}

main().catch((e) => {
  console.error(`::error::${(e as Error).message}`);
  process.exit(1);
});
