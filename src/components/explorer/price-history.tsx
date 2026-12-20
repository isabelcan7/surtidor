"use client";

import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { useEffect, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { FuelStats } from "@/lib/fuels";
import { formatPrice } from "@/lib/format";
import {
  fuelSeries,
  isoDayInMadrid,
  weekComparison,
  type HistoryPoint,
  type LastChange,
  type TrendPoint,
} from "@/lib/history";
import { BASE_PATH } from "@/lib/utils";

type Body = { points: HistoryPoint[]; collectedDays: number; lastChange: LastChange | null };
type Loaded = ({ stationId: string } & Body) | { stationId: string; error: true };

const W = 320;
const H = 132;
const PAD = { top: 10, right: 8, bottom: 22, left: 40 };

const dayLabel = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" });
const formatDay = (iso: string) => dayLabel.format(new Date(`${iso}T00:00:00Z`));
const longDayLabel = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const formatLongDay = (iso: string) => longDayLabel.format(new Date(`${iso}T00:00:00Z`));

export function PriceHistory({
  stationId,
  fuel,
  currentPrice,
  sourceDate,
}: {
  stationId: string;
  fuel: FuelStats;
  currentPrice: number;
  sourceDate: string;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${BASE_PATH}/datos/historial/${encodeURIComponent(stationId)}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: Body) => {
        if (!cancelled) setLoaded({ stationId, ...body });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ stationId, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [stationId]);

  const current = loaded?.stationId === stationId ? loaded : null;
  const series = useMemo<TrendPoint[]>(
    () =>
      current && !("error" in current)
        ? fuelSeries(current.points, fuel.id, { date: isoDayInMadrid(sourceDate), price: currentPrice })
        : [],
    [current, fuel.id, sourceDate, currentPrice],
  );
  const week = useMemo(() => weekComparison(series), [series]);

  return (
    <section className="px-5 pt-6" aria-labelledby="history-title">
      <div className="flex items-baseline justify-between">
        <h3 id="history-title" className="text-sm font-semibold">
          Evolución · {fuel.label}
        </h3>
        {series.length > 1 && <span className="text-xs text-muted-foreground">últimos {series.length} días</span>}
      </div>
      {current && !("error" in current) && current.lastChange && (
        <p className="mt-2 text-xs text-muted-foreground">
          Último cambio de precio: {formatLongDay(current.lastChange.date)}
          {current.lastChange.atLeast && " o antes"}
        </p>
      )}
      {!current ? (
        <p className="mt-2 text-xs text-muted-foreground">Cargando historial…</p>
      ) : "error" in current ? (
        <p className="mt-2 text-xs text-muted-foreground">No se ha podido cargar el historial.</p>
      ) : series.length < 2 ? (
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Aún estamos recopilando el histórico oficial de precios ({current.collectedDays} días guardados). Vuelve en
          unos minutos.
        </p>
      ) : (
        <>
          {week && <WeekNote diff={week.diff} average={week.average} days={week.days} unit={fuel.unit} />}
          <Chart series={series} unit={fuel.unit} active={active} onActive={setActive} />
          <details className="mt-1 text-xs">
            <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Ver como tabla</summary>
            <table className="mt-2 w-full tabular-nums">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1 font-medium">Día</th>
                  <th className="py-1 text-right font-medium">Precio ({fuel.unit})</th>
                </tr>
              </thead>
              <tbody>
                {[...series].reverse().map((p) => (
                  <tr key={p.date} className="border-t">
                    <td className="py-1">{formatDay(p.date)}</td>
                    <td className="py-1 text-right">{formatPrice(p.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}

function WeekNote({ diff, average, days, unit }: { diff: number; average: number; days: number; unit: string }) {
  const cents = Math.abs(diff * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 });
  const Icon = diff < 0 ? ArrowDownRight : diff > 0 ? ArrowUpRight : ArrowRight;
  const text =
    diff === 0
      ? "Igual que su media"
      : `${cents} cts ${diff < 0 ? "por debajo" : "por encima"} de su media`;
  return (
    <p className="mt-2 flex items-center gap-1.5 text-xs">
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span>
        {text} de los {days} días anteriores ({formatPrice(average)} {unit})
      </span>
    </p>
  );
}

function Chart({
  series,
  unit,
  active,
  onActive,
}: {
  series: TrendPoint[];
  unit: string;
  active: number | null;
  onActive: (i: number | null) => void;
}) {
  const prices = series.map((p) => p.price);
  let min = Math.min(...prices);
  let max = Math.max(...prices);
  if (max - min < 0.02) {
    const mid = (max + min) / 2;
    min = mid - 0.01;
    max = mid + 0.01;
  }
  const pad = (max - min) * 0.1;
  min -= pad;
  max += pad;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (series.length === 1 ? innerW / 2 : (i / (series.length - 1)) * innerW);
  const y = (p: number) => PAD.top + (1 - (p - min) / (max - min)) * innerH;
  const ticks = [min + pad, (min + max) / 2, max - pad];
  const path = series.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.price).toFixed(1)}`).join("");
  const point = active !== null ? series[active] : null;

  function pick(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - PAD.left) / innerW) * (series.length - 1));
    onActive(Math.max(0, Math.min(series.length - 1, i)));
  }

  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const start = active ?? series.length - 1;
    onActive(Math.max(0, Math.min(series.length - 1, start + (e.key === "ArrowRight" ? 1 : -1))));
  }

  return (
    <div className="relative mt-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
        role="img"
        aria-label={`Precio por día: ${series.map((p) => `${formatDay(p.date)} ${formatPrice(p.price)}`).join(", ")}`}
        tabIndex={0}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => onActive(null)}
        onFocus={() => onActive(series.length - 1)}
        onBlur={() => onActive(null)}
        onKeyDown={onKey}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
            <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[9px]">
              {formatPrice(t)}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={H - 6} className="fill-muted-foreground text-[9px]">
          {formatDay(series[0].date)}
        </text>
        <text x={W - PAD.right} y={H - 6} textAnchor="end" className="fill-muted-foreground text-[9px]">
          {formatDay(series.at(-1)!.date)}
        </text>
        <path d={path} fill="none" stroke="var(--chart-line)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {point && (
          <g>
            <line
              x1={x(active!)}
              x2={x(active!)}
              y1={PAD.top}
              y2={PAD.top + innerH}
              className="stroke-muted-foreground"
              strokeWidth={1}
            />
            <circle cx={x(active!)} cy={y(point.price)} r={4} fill="var(--chart-line)" className="stroke-background" strokeWidth={2} />
          </g>
        )}
      </svg>
      {point && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap shadow-sm tabular-nums"
          style={{
            left: `${(x(active!) / W) * 100}%`,
            transform: `translateX(${active! > series.length / 2 ? "-105%" : "5%"})`,
          }}
        >
          <span className="text-muted-foreground">{formatDay(point.date)}</span>{" "}
          <span className="font-medium">
            {formatPrice(point.price)} {unit}
          </span>
        </div>
      )}
    </div>
  );
}
