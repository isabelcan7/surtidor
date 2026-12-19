import type { Metadata } from "next";
import Link from "next/link";
import { SeoShell, Unavailable } from "@/components/seo/seo-shell";
import { formatPrice } from "@/lib/format";
import { average, provinces } from "@/server/places";
import { loadStations, openGraph } from "@/server/seo";

export const dynamic = "force-dynamic";

const title = "Gasolineras por provincia";
const description = "Precio medio de la gasolina y el gasóleo en cada provincia de España, con datos oficiales del Ministerio.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/gasolineras" },
  openGraph: openGraph(title, description, "/gasolineras"),
};

export default async function ProvincesPage() {
  const data = await loadStations();
  if (!data) return <Unavailable />;
  const list = provinces(data.snapshot.stations);

  return (
    <SeoShell crumbs={[{ href: "/", label: "Inicio" }, { label: "Provincias" }]} status={data.status}>
      <h1 className="text-3xl font-semibold tracking-tight">Precio de los carburantes por provincia</h1>
      <p className="mt-2 text-muted-foreground">
        {data.snapshot.stations.length.toLocaleString("es-ES")} gasolineras en {list.length} provincias.
      </p>
      <div className="mt-8 overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left">
              <th className="p-3 font-medium">Provincia</th>
              <th className="p-3 text-right font-medium">Gasolineras</th>
              <th className="p-3 text-right font-medium">Media Gasolina 95 E5</th>
              <th className="p-3 text-right font-medium">Media Gasóleo A</th>
            </tr>
          </thead>
          <tbody>
            {list.map((p) => {
              const g95 = average(p.stations, "g95e5");
              const goa = average(p.stations, "goa");
              return (
                <tr key={p.slug} className="border-b last:border-0">
                  <td className="p-3">
                    <Link href={`/gasolineras/${p.slug}`} className="font-medium hover:underline">
                      {p.name}
                    </Link>
                  </td>
                  <td className="p-3 text-right tabular-nums">{p.stations.length.toLocaleString("es-ES")}</td>
                  <td className="p-3 text-right tabular-nums">{g95 ? formatPrice(g95) : "—"}</td>
                  <td className="p-3 text-right tabular-nums">{goa ? formatPrice(goa) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SeoShell>
  );
}
