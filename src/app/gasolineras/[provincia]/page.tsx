import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SeoShell, StationTable, Unavailable } from "@/components/seo/seo-shell";
import { formatPrice } from "@/lib/format";
import { average, cheapest, findArea, municipalities, provinces, SEO_FUELS } from "@/server/places";
import { loadStations, openGraph } from "@/server/seo";
import { gasStationList, jsonLdScript } from "@/lib/structured-data";

export const revalidate = 1800;

export async function generateStaticParams() {
  return [];
}

async function load(slug: string) {
  const data = await loadStations();
  if (!data) return null;
  const province = findArea(provinces(data.snapshot.stations), slug);
  if (!province) notFound();
  return { data, province };
}

export async function generateMetadata({ params }: PageProps<"/gasolineras/[provincia]">): Promise<Metadata> {
  const { provincia } = await params;
  const loaded = await load(provincia);
  if (!loaded) return { title: "Gasolineras" };
  const { province } = loaded;
  const g95 = average(province.stations, "g95e5");
  const title = `Gasolineras más baratas en ${province.name}`;
  const description = `Precios oficiales de ${province.stations.length} gasolineras en ${province.name}.${g95 ? ` Gasolina 95 a ${formatPrice(g95)} €/l de media.` : ""}`;
  const url = `/gasolineras/${province.slug}`;
  return { title, description, alternates: { canonical: url }, openGraph: openGraph(title, description, url) };
}

export default async function ProvincePage({ params }: PageProps<"/gasolineras/[provincia]">) {
  const { provincia } = await params;
  const loaded = await load(provincia);
  if (!loaded) return <Unavailable />;
  const { data, province } = loaded;
  const fuels = data.snapshot.fuels.filter((f) => (SEO_FUELS as readonly string[]).includes(f.id));
  const towns = municipalities(province);
  const listed = [...new Map(fuels.flatMap((f) => cheapest(province.stations, f.id, 10)).map((s) => [s.id, s])).values()];

  return (
    <SeoShell
      crumbs={[{ href: "/", label: "Inicio" }, { href: "/gasolineras", label: "Provincias" }, { label: province.name }]}
      status={data.status}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript(gasStationList(listed, data.snapshot.fuels, `Gasolineras más baratas en ${province.name}`)),
        }}
      />
      <h1 className="text-3xl font-semibold tracking-tight">Gasolineras en {province.name}</h1>
      <p className="mt-2 text-muted-foreground">
        {province.stations.length.toLocaleString("es-ES")} gasolineras en {towns.length} municipios.
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {fuels.map((f) => {
          const avg = average(province.stations, f.id);
          const best = cheapest(province.stations, f.id, 1)[0];
          return (
            <div key={f.id} className="rounded-xl border p-4">
              <p className="text-sm text-muted-foreground">{f.label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {avg ? formatPrice(avg) : "—"} <span className="text-sm font-normal text-muted-foreground">{f.unit} de media</span>
              </p>
              {best && (
                <p className="mt-1 text-sm text-muted-foreground">
                  Más barata: {best.brand} ({formatPrice(best.prices[f.id])})
                </p>
              )}
            </div>
          );
        })}
      </div>

      {fuels.map((f) => (
        <section key={f.id} className="mt-10">
          <h2 className="mb-3 text-lg font-semibold">Las 10 más baratas · {f.label}</h2>
          <StationTable stations={cheapest(province.stations, f.id, 10)} fuels={fuels} />
        </section>
      ))}

      <section className="mt-10">
        <h2 className="mb-3 text-lg font-semibold">Municipios</h2>
        <ul className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-3">
          {towns.map((t) => (
            <li key={t.slug}>
              <Link href={`/gasolineras/${province.slug}/${t.slug}`} className="hover:underline">
                {t.name}
              </Link>{" "}
              <span className="text-muted-foreground">({t.stations.length})</span>
            </li>
          ))}
        </ul>
      </section>
    </SeoShell>
  );
}
