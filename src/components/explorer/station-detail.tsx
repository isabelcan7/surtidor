"use client";

import { ArrowLeft, Check, Copy, GitCompareArrows, Heart, Navigation, Share2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { FuelStats } from "@/lib/fuels";
import { formatPrice, titleCase } from "@/lib/format";
import type { Station } from "@/lib/normalize";
import { applyDiscount, type Discount } from "@/lib/query";
import { openStatus } from "@/lib/schedule";
import { PriceHistory } from "./price-history";
import { BASE_PATH } from "@/lib/utils";

type Props = {
  station: Station;
  fuels: FuelStats[];
  choiceId: string;
  selectedFuelId: string | null | undefined;
  sourceLabel: string;
  sourceDate: string;
  unchangedDays: number | undefined;
  discount: Discount | undefined;
  favorite: boolean;
  compared: boolean;
  now: Date;
  onBack: () => void;
  onToggleFavorite: () => void;
  onToggleCompare: () => void;
};

const SIDE: Record<string, string> = { D: "Margen derecho", I: "Margen izquierdo" };

function useCopied() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      setCopied(null);
    }
  };
  return { copied, copy };
}

export function StationDetail({
  station: s,
  fuels,
  choiceId,
  selectedFuelId,
  sourceLabel,
  sourceDate,
  unchangedDays,
  discount,
  favorite,
  compared,
  now,
  onBack,
  onToggleFavorite,
  onToggleCompare,
}: Props) {
  const { copied, copy } = useCopied();
  const status = openStatus(s.schedule, s.provinceId, now);
  const fullAddress = `${titleCase(s.address)}, ${s.postalCode} ${titleCase(s.locality || s.municipality)}, ${titleCase(s.province)}`;
  const hasCoords = s.lat !== null && s.lon !== null;
  const offered = fuels.filter((f) => s.prices[f.id] !== undefined);
  const historyFuel = offered.find((f) => f.id === selectedFuelId) ?? offered[0];

  const share = async () => {
    const url = `${location.origin}${BASE_PATH}/?e=${s.id}&f=${choiceId}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${s.brand} · ${titleCase(s.municipality)}`, url });
        return;
      } catch {}
    }
    void copy("share", url);
  };

  return (
    <article className="flex flex-col">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-background/95 px-3 py-2 backdrop-blur">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft /> Volver
        </Button>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onToggleFavorite}
            aria-pressed={favorite}
            aria-label={favorite ? "Quitar de favoritas" : "Guardar como favorita"}
          >
            <Heart className={favorite ? "fill-rose-500 text-rose-500" : ""} />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={share} aria-label="Compartir enlace">
            {copied === "share" ? <Check /> : <Share2 />}
          </Button>
        </div>
      </div>

      <header className="px-5 pt-5">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {titleCase(s.municipality)} · {titleCase(s.province)}
        </p>
        <h2 className="mt-1 text-xl font-semibold tracking-tight">{s.brand || "Sin rótulo"}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{fullAddress}</p>
        {status !== "unknown" && (
          <p className="mt-2 flex items-center gap-1.5 text-sm">
            <span className={`size-2 rounded-full ${status === "open" ? "bg-emerald-500" : "bg-zinc-400"}`} />
            <span className={status === "open" ? "font-medium text-emerald-700" : "text-muted-foreground"}>
              {status === "open" ? "Abierta ahora" : "Cerrada ahora"}
            </span>
            <span className="text-muted-foreground">· según horario declarado</span>
          </p>
        )}
      </header>

      <div className="grid grid-cols-2 gap-2 px-5 pt-4">
        {hasCoords ? (
          <Button
            render={
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}`}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
            nativeButton={false}
            size="lg"
          >
            <Navigation /> Cómo llegar
          </Button>
        ) : (
          <Button size="lg" disabled>
            <Navigation /> Sin ubicación
          </Button>
        )}
        <Button variant={compared ? "secondary" : "outline"} size="lg" onClick={onToggleCompare} aria-pressed={compared}>
          <GitCompareArrows /> {compared ? "En comparador" : "Comparar"}
        </Button>
      </div>
      {hasCoords && (
        <p className="px-5 pt-2 text-xs text-muted-foreground">
          También en{" "}
          <a
            className="underline underline-offset-2 hover:text-foreground"
            href={`https://maps.apple.com/?daddr=${s.lat},${s.lon}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Apple Maps
          </a>
        </p>
      )}

      <section className="px-5 pt-6" aria-labelledby="prices-title">
        <div className="flex items-baseline justify-between">
          <h3 id="prices-title" className="text-sm font-semibold">
            Precios
          </h3>
          <span className="text-xs text-muted-foreground">vigentes a {sourceLabel}</span>
        </div>
        {unchangedDays !== undefined && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
            Sus precios no han cambiado en {unchangedDays} días. Puede que la gasolinera haya dejado de
            actualizarlos: confírmalo antes de ir.
          </p>
        )}
        <ul className="mt-2 divide-y rounded-xl border">
          {offered.map((f) => {
            const price = s.prices[f.id];
            const diffCents = Math.round((price - f.median) * 1000) / 10;
            return (
              <li
                key={f.id}
                className={`flex items-center justify-between px-4 py-2.5 ${f.id === selectedFuelId ? "bg-muted/60" : ""}`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm">{f.label}</span>
                  {f.count >= 10 && (
                    <span
                      className={`block text-xs ${diffCents < 0 ? "text-emerald-700" : diffCents > 0 ? "text-rose-700" : "text-muted-foreground"}`}
                    >
                      {diffCents === 0
                        ? "En la mediana nacional"
                        : `${diffCents > 0 ? "+" : "−"}${Math.abs(diffCents).toLocaleString("es-ES")} cts vs mediana nacional`}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className="text-base font-semibold">{formatPrice(price)}</span>
                  <span className="ml-1 text-xs text-muted-foreground">{f.unit}</span>
                  {discount && (
                    <span className="block text-xs text-emerald-700">
                      {formatPrice(applyDiscount(price, discount))} con tu descuento
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        {selectedFuelId === undefined && (
          <p className="mt-2 text-xs text-muted-foreground">
            Esta estación no publica precio para el carburante seleccionado.
          </p>
        )}
      </section>

      {historyFuel && (
        <PriceHistory
          stationId={s.id}
          fuel={historyFuel}
          currentPrice={s.prices[historyFuel.id]}
          sourceDate={sourceDate}
        />
      )}

      <section className="space-y-3 px-5 py-6 text-sm">
        <h3 className="font-semibold">Información</h3>
        <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2.5">
          <dt className="text-muted-foreground">Horario</dt>
          <dd>{s.schedule || "No publicado"}</dd>
          <dt className="text-muted-foreground">Dirección</dt>
          <dd className="flex items-start justify-between gap-2">
            <span>{fullAddress}</span>
            <button
              type="button"
              onClick={() => copy("address", fullAddress)}
              className="shrink-0 text-muted-foreground hover:text-foreground"
              aria-label="Copiar dirección"
            >
              {copied === "address" ? <Check className="size-4" /> : <Copy className="size-4" />}
            </button>
          </dd>
          <dt className="text-muted-foreground">Coordenadas</dt>
          <dd className="tabular-nums">
            {hasCoords ? `${s.lat!.toFixed(5)}, ${s.lon!.toFixed(5)}` : "No válidas en la fuente oficial"}
          </dd>
          {SIDE[s.side] && (
            <>
              <dt className="text-muted-foreground">Ubicación</dt>
              <dd>{SIDE[s.side]}</dd>
            </>
          )}
          <dt className="text-muted-foreground">ID oficial</dt>
          <dd className="tabular-nums">{s.id}</dd>
        </dl>
      </section>
    </article>
  );
}
