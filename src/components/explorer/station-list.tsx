"use client";

import { Heart } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { formatDistance, formatEuros, formatPrice, titleCase } from "@/lib/format";
import { tierOf, type Row, type Tiers } from "@/lib/query";
import { openStatus } from "@/lib/schedule";
import { tierColor } from "./tier";

const PAGE = 40;

type Props = {
  rows: Row[];
  tiers: Tiers | null;
  unit: string;
  noteOf: (row: Row) => string | undefined;
  selectedId: string | null;
  favorites: ReadonlySet<string>;
  unchanged: Record<string, number>;
  tripSavings: { referenceId: string; net: ReadonlyMap<string, number> } | null;
  now: Date;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
};

export function StationList({
  rows,
  tiers,
  unit,
  noteOf,
  selectedId,
  favorites,
  unchanged,
  tripSavings,
  now,
  onSelect,
  onHover,
}: Props) {
  const [page, setPage] = useState({ rows, visible: PAGE });
  const visible = page.rows === rows ? page.visible : PAGE;
  const sentinel = useRef<HTMLDivElement>(null);
  const trusted = rows.filter((r) => unchanged[r.station.id] === undefined);
  const cheapest = trusted.length ? Math.min(...trusted.map((r) => r.price)) : null;

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting)
        setPage((p) => ({ rows, visible: (p.rows === rows ? p.visible : PAGE) + PAGE }));
    });
    io.observe(el);
    return () => io.disconnect();
  }, [rows]);

  return (
    <ul className="divide-y divide-border/70" onMouseLeave={() => onHover(null)}>
      {rows.slice(0, visible).map((r) => (
        <StationRow
          key={r.station.id}
          row={r}
          tiers={tiers}
          unit={unit}
          fuelNote={noteOf(r)}
          cheapest={r.price === cheapest && unchanged[r.station.id] === undefined}
          selected={r.station.id === selectedId}
          favorite={favorites.has(r.station.id)}
          unchangedDays={unchanged[r.station.id]}
          net={tripSavings?.net.get(r.station.id)}
          nearest={tripSavings?.referenceId === r.station.id}
          now={now}
          onSelect={onSelect}
          onHover={onHover}
        />
      ))}
      {visible < rows.length && (
        <li>
          <div ref={sentinel} className="py-6 text-center text-xs text-muted-foreground">
            Cargando más…
          </div>
        </li>
      )}
    </ul>
  );
}

const StationRow = memo(function StationRow({
  row,
  tiers,
  unit,
  fuelNote,
  cheapest,
  selected,
  favorite,
  unchangedDays,
  net,
  nearest,
  now,
  onSelect,
  onHover,
}: {
  row: Row;
  tiers: Tiers | null;
  unit: string;
  fuelNote: string | undefined;
  cheapest: boolean;
  selected: boolean;
  favorite: boolean;
  unchangedDays: number | undefined;
  net: number | undefined;
  nearest: boolean;
  now: Date;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const s = row.station;
  const tier = tierOf(row.price, tiers);
  const status = openStatus(s.schedule, s.provinceId, now);
  const distance = formatDistance(row.distanceKm);

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(s.id)}
        onMouseEnter={() => onHover(s.id)}
        onFocus={() => onHover(s.id)}
        aria-current={selected || undefined}
        className="group flex w-full items-start gap-3 px-5 py-3.5 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none aria-[current]:bg-muted"
      >
        <span
          className="mt-1.5 size-2.5 shrink-0 rounded-full ring-2 ring-background"
          style={{ backgroundColor: tierColor(tier) }}
          aria-hidden
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold tracking-tight">{s.brand || "Sin rótulo"}</span>
            {favorite && <Heart className="size-3 shrink-0 fill-rose-500 text-rose-500" aria-label="Favorita" />}
          </span>
          <span className="block truncate text-[13px] text-muted-foreground">
            {titleCase(s.address)} · {titleCase(s.municipality)}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {cheapest && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">Más barata</span>
            )}
            {fuelNote && <span className="font-medium tabular-nums">{fuelNote}</span>}
            {status === "open" && <span className="font-medium text-emerald-700">Abierta</span>}
            {status === "closed" && <span className="text-muted-foreground">Cerrada</span>}
            {distance && <span className="text-muted-foreground">{distance}</span>}
            {nearest ? (
              <span className="text-muted-foreground">La más cercana</span>
            ) : net !== undefined && net > 0 ? (
              <span className="font-medium text-emerald-700">Ahorras {formatEuros(net)}</span>
            ) : net !== undefined ? (
              <span className="text-muted-foreground">No compensa</span>
            ) : null}
            {s.lat === null && <span className="text-amber-700">Sin ubicación válida</span>}
            {unchangedDays !== undefined && (
              <span className="text-amber-700">Precio sin cambios en {unchangedDays} días</span>
            )}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-base font-semibold tabular-nums tracking-tight">{formatPrice(row.price)}</span>
          {row.listPrice !== row.price && (
            <span className="block text-[11px] tabular-nums text-muted-foreground line-through" aria-label="Precio sin descuento">
              {formatPrice(row.listPrice)}
            </span>
          )}
          <span className="block text-[11px] text-muted-foreground">
            {unit}
            {row.listPrice !== row.price && " con tu descuento"}
          </span>
        </span>
      </button>
    </li>
  );
});
