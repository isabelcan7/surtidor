import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SeoShell, StationTable } from "@/components/seo/seo-shell";
import { formatPrice } from "@/lib/format";
import { average, findArea, municipalities, provinces, SEO_FUELS } from "@/server/places";
import { loadStations, openGraph, townParams } from "@/server/seo";
import { gasStationList, jsonLdScript } from "@/lib/structured-data";

export const dynamicParams = false;

export async function generateStaticParams() {
  return townParams();
}

async function load(provinceSlug: string, townSlug: string) {
  const data = await loadStations();
  const province = findArea(provinces(data.snapshot.stations), provinceSlug);
  const town = province && findArea(municipalities(province), townSlug);
  if (!province || !town) notFound();
  return { data, province, town };
}

export async function generateMetadata({ params }: PageProps<"/gasolineras/[provincia]/[municipio]">): Promise<Metadata> {
  const { provincia, municipio } = await params;
  const { province, town } = await load(provincia, municipio);
  const goa = average(town.stations, "goa");
  const title = `Gasolineras en ${town.name} (${province.name}): precios hoy`;
  const description = `Precios oficiales de las ${town.stations.length} gasolineras de ${town.name}.${goa ? ` Gasóleo A a ${formatPrice(goa)} €/l de media.` : ""}`;
  const url = `/gasolineras/${province.slug}/${town.slug}`;
  return { title, description, alternates: { canonical: url }, openGraph: openGraph(title, description, url, `/gasolineras/${province.slug}/og.png`) };
}

export default async function TownPage({ params }: PageProps<"/gasolineras/[provincia]/[municipio]">) {
  const { provincia, municipio } = await params;
  const { data, province, town } = await load(provincia, municipio);
  const fuels = data.snapshot.fuels.filter(
    (f) => (SEO_FUELS as readonly string[]).includes(f.id) || town.stations.some((s) => s.prices[f.id] !== undefined),
  );
  const sorted = [...town.stations].sort(
    (a, b) => (a.prices.g95e5 ?? a.prices.goa ?? Infinity) - (b.prices.g95e5 ?? b.prices.goa ?? Infinity),
  );

  return (
    <SeoShell
      crumbs={[
        { href: "/", label: "Inicio" },
        { href: "/gasolineras", label: "Provincias" },
        { href: `/gasolineras/${province.slug}`, label: province.name },
        { label: town.name },
      ]}
      status={data.status}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript(gasStationList(sorted, data.snapshot.fuels, `Gasolineras en ${town.name}`)),
        }}
      />
      <h1 className="text-3xl font-semibold tracking-tight">Gasolineras en {town.name}</h1>
      <p className="mt-2 text-muted-foreground">
        {town.stations.length} {town.stations.length === 1 ? "gasolinera" : "gasolineras"} en {town.name}, {province.name}.
        Ordenadas por precio de la gasolina 95.
      </p>
      <div className="mt-8">
        <StationTable stations={sorted} fuels={fuels} />
      </div>
    </SeoShell>
  );
}
