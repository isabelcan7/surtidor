import { isoDayInMadrid } from "@/lib/history";
import { priceHistory } from "@/server/price-history";
import { refreshSeoPages } from "@/server/seo";
import { DataUnavailableError, stationStore } from "@/server/station-store";

export const dynamic = "force-dynamic";

export async function GET() {
  priceHistory.ensure();
  try {
    const { snapshot, status } = await stationStore.get();
    refreshSeoPages(status);
    const unchanged = await priceHistory.unchanged(snapshot.stations, isoDayInMadrid(status.sourceDate));
    return Response.json(
      { status, fuels: snapshot.fuels, quality: snapshot.quality, stations: snapshot.stations, unchanged },
      { headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } },
    );
  } catch (e) {
    const message = e instanceof DataUnavailableError ? e.message : "Error interno";
    console.error("[api/stations]", e);
    return Response.json({ error: message }, { status: 503, headers: { "Retry-After": "300" } });
  }
}
