import { priceHistory } from "@/server/price-history";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: RouteContext<"/api/stations/[id]/history">) {
  const { id } = await ctx.params;
  priceHistory.ensure();
  const [points, summary] = await Promise.all([priceHistory.forStation(id), priceHistory.summary()]);
  return Response.json(
    { points, collectedDays: summary.days },
    { headers: { "Cache-Control": "public, max-age=600, s-maxage=600" } },
  );
}
