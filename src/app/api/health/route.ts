import { type ChainCandidate, chainCandidates } from "@/lib/brands";
import type { Station } from "@/lib/normalize";
import { priceHistory } from "@/server/price-history";
import { refreshSeoPages } from "@/server/seo";
import { DataUnavailableError, stationStore } from "@/server/station-store";

export const dynamic = "force-dynamic";

const candidatesBySnapshot = new WeakMap<Station[], ChainCandidate[]>();

function brandCandidates(stations: Station[]): ChainCandidate[] {
  let candidates = candidatesBySnapshot.get(stations);
  if (!candidates) {
    candidates = chainCandidates(stations.map((s) => s.brand));
    candidatesBySnapshot.set(stations, candidates);
    if (candidates.length) {
      console.info(
        "[brands] Posibles cadenas sin revisar en src/lib/brands.ts:",
        candidates.map((c) => `${c.name} (${c.stations} + ${c.variants.length} variantes)`).join(", "),
      );
    }
  }
  return candidates;
}

export async function GET() {
  priceHistory.ensure();
  const history = await priceHistory.summary();
  try {
    const { snapshot, status } = await stationStore.get();
    refreshSeoPages(status);
    const ageMinutes = Math.round((Date.now() - Date.parse(status.sourceDate)) / 60_000);
    return Response.json(
      {
        status: status.stale ? "stale" : "ok",
        ...status,
        ageMinutes,
        history,
        brandCandidates: brandCandidates(snapshot.stations),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    const error = e instanceof DataUnavailableError ? e.message : "Error interno";
    return Response.json({ status: "down", error, history }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
