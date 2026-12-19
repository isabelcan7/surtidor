import { priceHistory } from "@/server/price-history";
import { DataUnavailableError, stationStore } from "@/server/station-store";

export const dynamic = "force-dynamic";

export async function GET() {
  priceHistory.ensure();
  const history = await priceHistory.summary();
  try {
    const { status } = await stationStore.get();
    const ageMinutes = Math.round((Date.now() - Date.parse(status.sourceDate)) / 60_000);
    return Response.json(
      { status: status.stale ? "stale" : "ok", ...status, ageMinutes, history },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    const error = e instanceof DataUnavailableError ? e.message : "Error interno";
    return Response.json({ status: "down", error, history }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
