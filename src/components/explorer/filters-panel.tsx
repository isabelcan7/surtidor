"use client";

import { LocateFixed, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { brandIndexOf } from "@/lib/brands";
import { choicePrice, type FuelChoice } from "@/lib/fuels";
import { formatPrice, titleCase } from "@/lib/format";
import type { Station } from "@/lib/normalize";
import { EMPTY_FILTERS, validDiscount, validTripValue, type Discount, type Filters, type Trip } from "@/lib/query";

type Props = {
  filters: Filters;
  stations: Station[];
  fuel: FuelChoice;
  hasOrigin: boolean;
  trip: Trip;
  onTripChange: (t: Trip) => void;
  discounts: Discount[];
  onDiscountsChange: (d: Discount[]) => void;
  onChange: (f: Filters) => void;
  onProvince: (provinceId: string | null) => void;
  onLocate: () => void;
  onClose: () => void;
};

const RADIUS_MAX = 50;
const BRANDS_COLLAPSED = 10;
const BRANDS_MAX = 200;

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
  discounts,
  onDiscountsChange,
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
      if (!choicePrice(s.prices, fuel)) continue;
      if (filters.provinceId && s.provinceId !== filters.provinceId) continue;
      const key = keyOf(s.brand);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts]
      .map(([key, count]) => [key, labelOf(key), count] as const)
      .sort((a, b) => b[2] - a[2]);
  }, [stations, fuel, filters.provinceId]);

  const allBrands = useMemo(() => {
    const { keyOf, labelOf } = brandIndexOf(stations);
    const counts = new Map<string, number>();
    for (const s of stations) counts.set(keyOf(s.brand), (counts.get(keyOf(s.brand)) ?? 0) + 1);
    return [...counts]
      .filter(([, count]) => count > 1)
      .sort((a, b) => b[1] - a[1])
      .map(([key]) => [key, labelOf(key)] as const);
  }, [stations]);

  const q = brandQuery.trim().toLocaleLowerCase("es");
  const matching = q ? brands.filter(([, label]) => label.toLocaleLowerCase("es").includes(q)) : brands;
  const shownBrands = showAllBrands || q ? matching.slice(0, BRANDS_MAX) : matching.slice(0, BRANDS_COLLAPSED);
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
          <Button variant="ghost" size="icon-lg" onClick={onClose} aria-label="Cerrar filtros">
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

      <DiscountsSection brands={allBrands} discounts={discounts} onChange={onDiscountsChange} />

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
        {shownBrands.length === BRANDS_MAX && matching.length > BRANDS_MAX && (
          <p className="text-xs text-muted-foreground">
            Se muestran {BRANDS_MAX} de {matching.length.toLocaleString("es-ES")}. Usa «Buscar marca» para encontrar el resto.
          </p>
        )}
        {!q && brands.length > BRANDS_COLLAPSED && (
          <button
            type="button"
            className="text-xs font-medium underline-offset-2 hover:underline"
            onClick={() => setShowAllBrands((v) => !v)}
          >
            {showAllBrands ? "Ver menos" : brands.length > BRANDS_MAX ? `Ver las ${BRANDS_MAX} con más gasolineras` : `Ver todas (${brands.length})`}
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

function DiscountsSection({
  brands,
  discounts,
  onChange,
}: {
  brands: readonly (readonly [string, string])[];
  discounts: Discount[];
  onChange: (d: Discount[]) => void;
}) {
  const [brand, setBrand] = useState("");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<Discount["unit"]>("cts");
  const labels = new Map(brands);
  const candidate = { brand, amount: Number(amount.replace(",", ".")), unit };
  const valid = validDiscount(candidate);

  return (
    <section className="space-y-2.5">
      <span className="text-xs font-medium text-muted-foreground">Mis descuentos</span>
      {discounts.length > 0 && (
        <ul className="space-y-1">
          {discounts.map((d) => (
            <li key={d.brand} className="flex items-center justify-between rounded-md bg-muted/60 px-2.5 py-1.5 text-sm">
              <span>
                {labels.get(d.brand) ?? d.brand} · {d.amount.toLocaleString("es-ES")} {d.unit === "cts" ? "cts/l" : "%"}
              </span>
              <button
                type="button"
                className="text-xs underline-offset-2 hover:underline"
                onClick={() => onChange(discounts.filter((x) => x.brand !== d.brand))}
                aria-label={`Quitar descuento de ${labels.get(d.brand) ?? d.brand}`}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid grid-cols-[1fr_4.5rem_4.5rem] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          onChange([...discounts.filter((x) => x.brand !== candidate.brand), candidate]);
          setAmount("");
        }}
      >
        <select
          aria-label="Cadena"
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          className="h-9 min-w-0 rounded-lg border bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="">Cadena…</option>
          {brands.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <Input aria-label="Descuento" inputMode="decimal" placeholder="10" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <select
          aria-label="Unidad del descuento"
          value={unit}
          onChange={(e) => setUnit(e.target.value as Discount["unit"])}
          className="h-9 rounded-lg border bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="cts">cts/l</option>
          <option value="%">%</option>
        </select>
        <Button type="submit" variant="outline" size="sm" className="col-span-3" disabled={!valid}>
          Añadir descuento
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        Se aplica a todas las gasolineras de la cadena: precios, orden, colores y ahorro. Se guarda solo en este
        navegador.
      </p>
    </section>
  );
}
