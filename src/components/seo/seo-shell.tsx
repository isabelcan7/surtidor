import Link from "next/link";
import type { ReactNode } from "react";
import { StaleBanner } from "@/components/explorer/data-status";
import { formatPrice, formatSourceDate, titleCase } from "@/lib/format";
import type { FuelStats } from "@/lib/fuels";
import type { Station } from "@/lib/normalize";
import type { DataStatus } from "@/server/station-store";

export function SeoShell({
  crumbs,
  status,
  children,
}: {
  crumbs: { href?: string; label: string }[];
  status: DataStatus;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <span className="flex size-8 items-center justify-center rounded-[10px] bg-foreground text-background">
              <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
                <path d="M12 2.5c3.6 4.4 6 7.9 6 11.1a6 6 0 1 1-12 0c0-3.2 2.4-6.7 6-11.1Z" />
              </svg>
            </span>
            Surtidor
          </Link>
          <Link href="/" className="text-sm font-medium underline-offset-4 hover:underline">
            Abrir el mapa
          </Link>
        </div>
      </header>
      <StaleBanner status={status} />
      <main className="mx-auto max-w-5xl px-5 py-10">
        <nav aria-label="Migas de pan" className="mb-6 text-sm text-muted-foreground">
          {crumbs.map((c, i) => (
            <span key={c.label}>
              {i > 0 && <span className="mx-2">/</span>}
              {c.href ? (
                <Link href={c.href} className="hover:text-foreground">
                  {c.label}
                </Link>
              ) : (
                <span className="text-foreground">{c.label}</span>
              )}
            </span>
          ))}
        </nav>
        {children}
        <p className="mt-12 border-t pt-6 text-xs leading-relaxed text-muted-foreground">
          Precios oficiales publicados por el Ministerio para la Transición Ecológica y el Reto Demográfico, vigentes a{" "}
          {formatSourceDate(status.sourceDate, status.source)}
          {status.source === "daily" ? " (histórico diario)" : " (hora peninsular)"}. Precios de venta al público en €/litro (gases en €/kg).
        </p>
      </main>
    </div>
  );
}

export function StationTable({ stations, fuels }: { stations: Station[]; fuels: FuelStats[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/40 text-left">
            <th className="p-3 font-medium">Gasolinera</th>
            {fuels.map((f) => (
              <th key={f.id} className="p-3 text-right font-medium whitespace-nowrap">
                {f.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {stations.map((s) => (
            <tr key={s.id} className="border-b last:border-0">
              <td className="p-3">
                <Link href={`/?e=${s.id}`} className="font-medium hover:underline">
                  {s.brand || "Sin rótulo"}
                </Link>
                <span className="block text-xs text-muted-foreground">
                  {titleCase(s.address)} · {titleCase(s.municipality)}
                </span>
              </td>
              {fuels.map((f) => (
                <td key={f.id} className="p-3 text-right tabular-nums whitespace-nowrap">
                  {s.prices[f.id] !== undefined ? (
                    formatPrice(s.prices[f.id])
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Unavailable() {
  return (
    <div className="mx-auto max-w-md p-10 text-center">
      <h1 className="text-lg font-semibold">Precios no disponibles ahora mismo</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        La API oficial del Ministerio no responde y no hay una copia válida guardada. Vuelve a intentarlo en unos minutos.
      </p>
    </div>
  );
}
