import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SeoShell, StationTable, Unavailable } from "@/components/seo/seo-shell";
import { formatPrice } from "@/lib/format";
import { average, findArea, municipalities, provinces, SEO_FUELS } from "@/server/places";
import { loadStations, openGraph } from "@/server/seo";
import { gasStationList, jsonLdScript } from "@/lib/structured-data";

export const revalidate = 1800;

export async function generateStaticParams() {
  return [];
}

async function load(provinceSlug: string, townSlug: string) {
  const data = await loadStations();
  if (!data) return null;
  const province = findArea(provinces(data.snapshot.stations), provinceSlug);
  const town = province && findArea(municipalities(province), townSlug);
  if (!province || !town) notFound();
  return { data, province, town };
}

export async function generateMetadata({ params }: PageProps<"/gasolineras/[provincia]/[municipio]">): Promise<Metadata> {
  const { provincia, municipio } = await params;
  const loaded = await load(provincia, municipio);
  if (!loaded) return { title: "Gasolineras" };
  const { province, town } = loaded;
  const goa = average(town.stations, "goa");
  const title = `Gasolineras en ${town.name} (${province.name}): precios hoy`;
  const description = `Precios oficiales de las ${town.stations.length} gasolineras de ${town.name}.${goa ? ` Gasóleo A a ${formatPrice(goa)} €/l de media.` : ""}`;
  const url = `/gasolineras/${province.slug}/${town.slug}`;
  return { title, description, alternates: { canonical: url }, openGraph: openGraph(title, description, url) };
}

export default async function TownPage({ params }: PageProps<"/gasolineras/[provincia]/[municipio]">) {
  const { provincia, municipio } = await params;
  const loaded = await load(provincia, municipio);
  if (!loaded) return <Unavailable />;
  const { data, province, town } = loaded;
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
