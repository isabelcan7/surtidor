import type { MetadataRoute } from "next";
import { municipalities, provinces } from "@/server/places";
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
  for (const p of provinces(data.snapshot.stations)) {
    entries.push({ url: `${base}/gasolineras/${p.slug}`, changeFrequency: "daily", priority: 0.7 });
    for (const m of municipalities(p)) {
      entries.push({ url: `${base}/gasolineras/${p.slug}/${m.slug}`, changeFrequency: "daily", priority: 0.5 });
    }
  }
  return entries;
}
