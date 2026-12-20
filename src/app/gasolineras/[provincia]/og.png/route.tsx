import { ogCard } from "@/components/seo/og-card";
import { findArea, provinces, SEO_FUELS } from "@/server/places";
import { loadStations, provinceParams } from "@/server/seo";

export const dynamic = "force-static";
export const dynamicParams = false;

export async function generateStaticParams() {
  return provinceParams();
}

export async function GET(_req: Request, { params }: RouteContext<"/gasolineras/[provincia]/og.png">) {
  const { provincia } = await params;
  const data = await loadStations();
  const province = findArea(provinces(data.snapshot.stations), provincia);
  return ogCard({
    title: province ? `Gasolineras en ${province.name}` : "Gasolineras en España",
    subtitle: province ? `${province.stations.length.toLocaleString("es-ES")} gasolineras · precios de hoy` : "Precios de hoy",
    stations: province?.stations ?? [],
    fuels: data.snapshot.fuels.filter((f) => (SEO_FUELS as readonly string[]).includes(f.id)),
    status: data.status,
  });
}
