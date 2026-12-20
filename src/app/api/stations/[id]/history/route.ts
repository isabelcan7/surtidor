import { isoDayInMadrid } from "@/lib/history";
import { priceHistory } from "@/server/price-history";
import { stationStore } from "@/server/station-store";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: RouteContext<"/api/stations/[id]/history">) {
  const { id } = await ctx.params;
  priceHistory.ensure();
  const [points, summary, current] = await Promise.all([
    priceHistory.forStation(id),
    priceHistory.summary(),
    stationStore.get().catch(() => null),
  ]);
  const lastChange = current
    ? ((await priceHistory.lastChanges(current.snapshot.stations, isoDayInMadrid(current.status.sourceDate))).get(id) ??
      null)
    : null;
  return Response.json(
    { points, collectedDays: summary.days, lastChange },
    { headers: { "Cache-Control": "public, max-age=600, s-maxage=600" } },
  );
}
