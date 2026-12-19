import { OG_SIZE, ogCard } from "@/components/seo/og-card";
import { findArea, municipalities, provinces, SEO_FUELS } from "@/server/places";
import { loadStations } from "@/server/seo";

export const revalidate = 1800;
export const alt = "Precio medio y más barato de la gasolina y el gasóleo en el municipio";
export const size = OG_SIZE;
export const contentType = "image/png";

export async function generateStaticParams() {
  return [];
}

export default async function Image({ params }: { params: Promise<{ provincia: string; municipio: string }> }) {
  const { provincia, municipio } = await params;
  const data = await loadStations();
  const province = data && findArea(provinces(data.snapshot.stations), provincia);
  const town = province && findArea(municipalities(province), municipio);
  return ogCard({
    title: town ? `Gasolineras en ${town.name}` : "Gasolineras en España",
    subtitle: town && province ? `${province.name} · ${town.stations.length} gasolineras` : "Precios de hoy",
    stations: town?.stations ?? [],
    fuels: data?.snapshot.fuels.filter((f) => (SEO_FUELS as readonly string[]).includes(f.id)) ?? [],
    status: data?.status ?? null,
  });
}
