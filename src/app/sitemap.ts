import type { MetadataRoute } from "next";
import { isoDayInMadrid } from "@/lib/history";
import type { Station } from "@/lib/normalize";
import { municipalities, provinces } from "@/server/places";
import { priceHistory } from "@/server/price-history";
import { stationStore } from "@/server/station-store";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const entries: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/gasolineras`, changeFrequency: "daily", priority: 0.8 },
  ];
  const data = await stationStore.get().catch(() => null);
  if (!data) return entries;
  const today = isoDayInMadrid(data.status.sourceDate);
  const changes = await priceHistory.lastChanges(data.snapshot.stations, today);
  const lastModified = (stations: Station[]) =>
    stations.reduce((latest, s) => {
      const date = changes.get(s.id)?.date ?? today;
      return date > latest ? date : latest;
    }, "");
  entries[1].lastModified = lastModified(data.snapshot.stations);
  for (const p of provinces(data.snapshot.stations)) {
    entries.push({
      url: `${base}/gasolineras/${p.slug}`,
      lastModified: lastModified(p.stations),
      changeFrequency: "daily",
      priority: 0.7,
    });
    for (const m of municipalities(p)) {
      entries.push({
        url: `${base}/gasolineras/${p.slug}/${m.slug}`,
        lastModified: lastModified(m.stations),
        changeFrequency: "daily",
        priority: 0.5,
      });
    }
  }
  return entries;
}
