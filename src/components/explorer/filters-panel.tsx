"use client";

import { LocateFixed, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { brandIndexOf } from "@/lib/brands";
import type { FuelStats } from "@/lib/fuels";
import { formatPrice, titleCase } from "@/lib/format";
import type { Station } from "@/lib/normalize";
import { EMPTY_FILTERS, validTripValue, type Filters, type Trip } from "@/lib/query";

type Props = {
  filters: Filters;
  stations: Station[];
  fuel: FuelStats;
  hasOrigin: boolean;
  trip: Trip;
  onTripChange: (t: Trip) => void;
  onChange: (f: Filters) => void;
  onProvince: (provinceId: string | null) => void;
  onLocate: () => void;
  onClose: () => void;
};

const RADIUS_MAX = 50;
const BRANDS_COLLAPSED = 10;

export function activeFilterCount(f: Filters): number {
  return (
    (f.brands.length ? 1 : 0) +
    (f.priceMin !== null || f.priceMax !== null ? 1 : 0) +
    (f.radiusKm !== null ? 1 : 0) +
    (f.openNow ? 1 : 0) +
    (f.favoritesOnly ? 1 : 0) +
    (f.hideUnchanged ? 1 : 0) +
    (f.provinceId ? 1 : 0)
  );
}

export function FiltersPanel({
  filters,
  stations,
  fuel,
  hasOrigin,
  trip,
  onTripChange,
  onChange,
  onProvince,
  onLocate,
  onClose,
}: Props) {
  const [brandQuery, setBrandQuery] = useState("");
  const [showAllBrands, setShowAllBrands] = useState(false);
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });

  const provinces = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of stations) if (s.provinceId) map.set(s.provinceId, titleCase(s.province));
    return [...map].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [stations]);

  const brands = useMemo(() => {
    const { keyOf, labelOf } = brandIndexOf(stations);
    const counts = new Map<string, number>();
    for (const s of stations) {
      if (s.prices[fuel.id] === undefined) continue;
      if (filters.provinceId && s.provinceId !== filters.provinceId) continue;
      const key = keyOf(s.brand);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts]
      .map(([key, count]) => [key, labelOf(key), count] as const)
      .sort((a, b) => b[2] - a[2]);
  }, [stations, fuel.id, filters.provinceId]);

  const q = brandQuery.trim().toLocaleLowerCase("es");
  const matching = q ? brands.filter(([, label]) => label.toLocaleLowerCase("es").includes(q)) : brands;
  const shownBrands = showAllBrands || q ? matching.slice(0, 200) : matching.slice(0, BRANDS_COLLAPSED);
  const selectedBrands = new Set(filters.brands);

  const priceRange = [filters.priceMin ?? fuel.min, filters.priceMax ?? fuel.max];

  return (
    <div className="space-y-6 px-5 py-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Filtros</h2>
        <div className="flex items-center gap-1">
          {activeFilterCount(filters) > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange(EMPTY_FILTERS);
                onProvince(null);
              }}
            >
              Limpiar
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Cerrar filtros">
            <X />
          </Button>
        </div>
      </div>

      <section className="space-y-2">
        <label htmlFor="province" className="text-xs font-medium text-muted-foreground">
          Provincia
        </label>
        <select
          id="province"
          value={filters.provinceId ?? ""}
          onChange={(e) => onProvince(e.target.value || null)}
          className="h-9 w-full rounded-lg border bg-background px-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="">Toda España</option>
          {provinces.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </section>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium text-muted-foreground">Precio ({fuel.unit})</span>
          <span className="text-xs tabular-nums">
            {formatPrice(priceRange[0])} – {formatPrice(priceRange[1])}
          </span>
        </div>
        <Slider
          min={fuel.min}
          max={fuel.max}
          step={0.001}
          value={priceRange}
          onValueChange={(v) => {
            const [min, max] = v as number[];
            set({ priceMin: min <= fuel.min ? null : min, priceMax: max >= fuel.max ? null : max });
          }}
          aria-label="Rango de precio"
        />
      </section>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium text-muted-foreground">Distancia máxima</span>
          <span className="text-xs tabular-nums">{filters.radiusKm ? `${filters.radiusKm} km` : "Sin límite"}</span>
        </div>
        {hasOrigin ? (
          <Slider
            min={1}
            max={RADIUS_MAX}
            step={1}
            value={filters.radiusKm ?? RADIUS_MAX}
            onValueChange={(v) => {
              const km = Array.isArray(v) ? v[0] : v;
              set({ radiusKm: km >= RADIUS_MAX ? null : km });
            }}
            aria-label="Distancia máxima en kilómetros"
          />
        ) : (
          <Button variant="outline" size="sm" className="w-full" onClick={onLocate}>
            <LocateFixed /> Usar mi ubicación para filtrar por distancia
          </Button>
        )}
      </section>

      <section className="space-y-2.5">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={filters.openNow} onCheckedChange={(v) => set({ openNow: v === true })} />
          Abiertas ahora
          <span className="text-xs text-muted-foreground">(según horario declarado)</span>
        </label>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={filters.favoritesOnly} onCheckedChange={(v) => set({ favoritesOnly: v === true })} />
          Solo favoritas
        </label>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={filters.hideUnchanged} onCheckedChange={(v) => set({ hideUnchanged: v === true })} />
          Ocultar precios sin cambios
          <span className="text-xs text-muted-foreground">(7 días o más)</span>
        </label>
      </section>

      <section className="space-y-2.5">
        <span className="text-xs font-medium text-muted-foreground">¿Me compensa ir?</span>
        <div className="grid grid-cols-2 gap-3">
          <TripField label="Litros que repostas" field="amount" trip={trip} onTripChange={onTripChange} />
          <TripField label="Consumo (L/100 km)" field="consumption" trip={trip} onTripChange={onTripChange} />
        </div>
        <p className="text-xs text-muted-foreground">
          Con tu ubicación, la lista muestra cuánto ahorras frente a la gasolinera más cercana con precio actualizado, descontando el
          combustible del desvío. Se guarda solo en este navegador.
        </p>
      </section>

      <section className="space-y-2.5">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium text-muted-foreground">Marca</span>
          {filters.brands.length > 0 && (
            <button type="button" className="text-xs underline-offset-2 hover:underline" onClick={() => set({ brands: [] })}>
              Quitar ({filters.brands.length})
            </button>
          )}
        </div>
        <Input placeholder="Buscar marca" value={brandQuery} onChange={(e) => setBrandQuery(e.target.value)} />
        <ul className="space-y-0.5">
          {shownBrands.map(([brand, label, count]) => (
            <li key={brand}>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-1 py-1 text-sm hover:bg-muted/60">
                <Checkbox
                  checked={selectedBrands.has(brand)}
                  onCheckedChange={(v) =>
                    set({ brands: v === true ? [...filters.brands, brand] : filters.brands.filter((b) => b !== brand) })
                  }
                />
                <span className="flex-1 truncate">{label}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
              </label>
            </li>
          ))}
        </ul>
        {!q && brands.length > BRANDS_COLLAPSED && (
          <button
            type="button"
            className="text-xs font-medium underline-offset-2 hover:underline"
            onClick={() => setShowAllBrands((v) => !v)}
          >
            {showAllBrands ? "Ver menos" : `Ver todas (${brands.length})`}
          </button>
        )}
      </section>
    </div>
  );
}

function TripField({
  label,
  field,
  trip,
  onTripChange,
}: {
  label: string;
  field: keyof Trip;
  trip: Trip;
  onTripChange: (t: Trip) => void;
}) {
  const id = `trip-${field}`;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs">
        {label}
      </label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        step={field === "amount" ? 1 : 0.1}
        defaultValue={trip[field]}
        onChange={(e) => {
          const value = e.target.valueAsNumber;
          if (validTripValue(field, value)) onTripChange({ ...trip, [field]: value });
        }}
      />
    </div>
  );
}
