import { OG_SIZE, ogCard } from "@/components/seo/og-card";
import { findArea, provinces, SEO_FUELS } from "@/server/places";
import { loadStations } from "@/server/seo";

export const revalidate = 1800;
export const alt = "Precio medio y más barato de la gasolina y el gasóleo en la provincia";
export const size = OG_SIZE;
export const contentType = "image/png";

export async function generateStaticParams() {
  return [];
}

export default async function Image({ params }: { params: Promise<{ provincia: string }> }) {
  const { provincia } = await params;
  const data = await loadStations();
  const province = data && findArea(provinces(data.snapshot.stations), provincia);
  return ogCard({
    title: province ? `Gasolineras en ${province.name}` : "Gasolineras en España",
    subtitle: province ? `${province.stations.length.toLocaleString("es-ES")} gasolineras · precios de hoy` : "Precios de hoy",
    stations: province?.stations ?? [],
    fuels: data?.snapshot.fuels.filter((f) => (SEO_FUELS as readonly string[]).includes(f.id)) ?? [],
    status: data?.status ?? null,
  });
}
