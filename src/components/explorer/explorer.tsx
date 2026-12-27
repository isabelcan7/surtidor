"use client";

import { GitCompareArrows, List, LocateFixed, Map as MapIcon, RefreshCw, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { choicePrice, DEFAULT_FUEL_ID, findChoice, groupFuels } from "@/lib/fuels";
import { formatPrice, formatSourceDate } from "@/lib/format";
import { brandIndexOf } from "@/lib/brands";
import { boundsOf, type Bounds } from "@/lib/geo";
import {
  EMPTY_FILTERS,
  netSavings,
  parseDiscounts,
  parseTrip,
  priceTiers,
  selectRows,
  sortRows,
  summarize,
  withinBounds,
  type Discount,
  type Filters,
  type Row,
  type SortKey,
  type Trip,
} from "@/lib/query";
import { BottomSheet, SHEET_HEIGHT, type SheetSnap } from "./bottom-sheet";
import { CompareDialog } from "./compare-dialog";
import { DataStatusBadge, StaleBanner } from "./data-status";
import { activeFilterCount, FiltersPanel } from "./filters-panel";
import { FuelOptions } from "./fuel-options";
import { FuelSelect } from "./fuel-select";
import { MapView, type MapHandle } from "./map-view";
import { SearchBox } from "./search-box";
import { StationDetail } from "./station-detail";
import { StationList } from "./station-list";
import { TIER_STYLE } from "./tier";
import type { DataStatus } from "@/server/station-store";
import type { Place } from "./types";
import { useStations } from "./use-stations";
import { useStoredIds, useStoredValue } from "./use-stored-ids";

const SORTS: { value: SortKey; label: string }[] = [
  { value: "price-asc", label: "Más baratas" },
  { value: "price-desc", label: "Más caras" },
  { value: "distance", label: "Más cercanas" },
  { value: "savings", label: "Mayor ahorro" },
  { value: "name", label: "Nombre (A-Z)" },
];

function useIsDesktop() {
  const [desktop, setDesktop] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return desktop;
}

function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function Explorer() {
  const { data, error, loading, retry } = useStations();
  const desktop = useIsDesktop();
  const now = useNow();
  const mapRef = useRef<MapHandle>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [initialUrl] = useState(() =>
    typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search),
  );
  const [fuelId, setFuelId] = useState(() => initialUrl.get("f") ?? DEFAULT_FUEL_ID);
  const [sort, setSort] = useState<SortKey>("price-asc");
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [listBounds, setListBounds] = useState<Bounds | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(() => initialUrl.get("e"));
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [snap, setSnap] = useState<SheetSnap>(() => (initialUrl.get("e") ? "half" : "peek"));
  const [toast, setToast] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [searchKey, setSearchKey] = useState(0);
  const favorites = useStoredIds("surtidor:favoritas");
  const compare = useStoredIds("surtidor:comparador", 4);
  const [storedTrip, storeTrip] = useStoredValue("surtidor:repostaje");
  const trip = useMemo(() => parseTrip(storedTrip), [storedTrip]);
  const setTrip = useCallback((t: Trip) => storeTrip(JSON.stringify(t)), [storeTrip]);
  const [storedDiscounts, storeDiscounts] = useStoredValue("surtidor:descuentos");
  const discounts = useMemo(() => parseDiscounts(storedDiscounts), [storedDiscounts]);
  const setDiscounts = useCallback(
    (next: Discount[]) => storeDiscounts(next.length ? JSON.stringify(next) : null),
    [storeDiscounts],
  );
  const initialFocusDone = useRef(false);

  const stations = useMemo(() => data?.stations ?? [], [data]);
  const byId = useMemo(() => new Map(stations.map((s) => [s.id, s])), [stations]);
  const favoriteSet = useMemo(() => new Set(favorites.ids), [favorites.ids]);
  const fuelGroups = useMemo(() => groupFuels(data?.fuels ?? []), [data]);
  const fuel = useMemo(
    () => findChoice(fuelGroups, fuelId) ?? findChoice(fuelGroups, DEFAULT_FUEL_ID),
    [fuelGroups, fuelId],
  );
  const noteOf = useCallback(
    ({ station, fuelId: priced }: Row) => {
      if (fuel?.average) return `95: ${formatPrice(station.prices.g95e5)} · Diésel: ${formatPrice(station.prices.goa)}`;
      return priced === fuel?.fuelIds[0] ? undefined : data?.fuels.find((f) => f.id === priced)?.label;
    },
    [data, fuel],
  );
  const origin = useMemo(() => (place ? { lat: place.lat, lon: place.lon } : null), [place]);

  const unchanged = useMemo(() => data?.unchanged ?? {}, [data]);
  const rows = useMemo(
    () => (fuel ? selectRows(stations, fuel, filters, { origin, favorites: favoriteSet, unchanged, discounts, now })
        : []),
    [stations, fuel, filters, origin, favoriteSet, unchanged, discounts, now],
  );
  const tripSavings = useMemo(
    () => (origin && fuel?.unit === "€/l" ? netSavings(rows, trip, unchanged) : null),
    [origin, fuel?.unit, rows, trip, unchanged],
  );
  const viewRows = useMemo(() => withinBounds(rows, listBounds), [rows, listBounds]);
  const sortedRows = useMemo(() => sortRows(viewRows, sort, tripSavings?.net), [viewRows, sort, tripSavings]);
  const tiers = useMemo(() => priceTiers(viewRows.map((r) => r.price)), [viewRows]);
  const mapTiers = useMemo(
    () => (bounds === listBounds ? tiers : priceTiers(withinBounds(rows, bounds).map((r) => r.price))),
    [bounds, listBounds, tiers, rows],
  );
  const summary = useMemo(() => summarize(viewRows), [viewRows]);
  const selected = selectedId ? byId.get(selectedId) ?? null : null;
  const listKey = JSON.stringify([listBounds, sort, fuel?.id, filters, origin]);

  useEffect(() => {
    listRef.current?.scrollTo(0, 0);
  }, [listKey]);

  const notify = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    if (!data || initialFocusDone.current) return;
    initialFocusDone.current = true;
    const station = selectedId ? data.stations.find((s) => s.id === selectedId) : undefined;
    if (station?.lat != null) mapRef.current?.focus(station.lat, station.lon!, 15, { detail: true });
  }, [data, selectedId]);

  useEffect(() => {
    if (!data) return;
    const params = new URLSearchParams(location.search);
    params.set("f", fuel?.id ?? fuelId);
    if (selectedId) params.set("e", selectedId);
    else params.delete("e");
    history.replaceState(null, "", `${location.pathname}?${params}`);
  }, [data, fuel?.id, fuelId, selectedId]);

  const select = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      setHoveredId(null);
      setFiltersOpen(false);
      if (!id) return;
      const s = byId.get(id);
      if (s?.lat != null) mapRef.current?.focus(s.lat, s.lon!, 14, { detail: true, returnable: true });
      setSnap((prev) => (prev === "peek" ? "half" : prev));
    },
    [byId],
  );

  const closeDetail = useCallback(() => {
    setSelectedId(null);
    mapRef.current?.back();
  }, []);

  const onBoundsChange = useCallback((next: Bounds, keepList: boolean) => {
    setBounds(next);
    if (!keepList) setListBounds(next);
  }, []);

  const locate = useCallback(() => {
    if (!("geolocation" in navigator)) {
      notify("Tu navegador no permite obtener la ubicación");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const p: Place = { label: "Tu ubicación", lat: pos.coords.latitude, lon: pos.coords.longitude, kind: "user" };
        setPlace(p);
        setSearchKey((k) => k + 1);
        mapRef.current?.focus(p.lat, p.lon, 13);
      },
      (err) => {
        setLocating(false);
        notify(err.code === err.PERMISSION_DENIED ? "Permiso de ubicación denegado" : "No se pudo obtener tu ubicación");
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }, [notify]);

  const onProvince = useCallback(
    (provinceId: string | null) => {
      setFilters((f) => ({ ...f, provinceId }));
      if (!provinceId) return;
      const b = boundsOf(
        stations
          .filter((s) => s.provinceId === provinceId && s.lat !== null)
          .map((s) => ({ lat: s.lat!, lon: s.lon! })),
      );
      if (b) mapRef.current?.fit(b);
    },
    [stations],
  );

  const onPlace = useCallback((p: Place, zoom: number) => {
    setPlace(p);
    setSelectedId(null);
    mapRef.current?.focus(p.lat, p.lon, zoom);
  }, []);

  if (error && !data) {
    return (
      <div className="flex h-dvh items-center justify-center p-6">
        <div className="max-w-md space-y-4 text-center">
          <Logo />
          <h2 className="text-lg font-semibold">No podemos mostrar los precios ahora mismo</h2>
          <p className="text-sm text-muted-foreground">
            La API oficial del Ministerio no responde y no tenemos una copia válida guardada. No mostramos datos
            inventados: vuelve a intentarlo en unos minutos.
          </p>
          <p className="text-xs text-muted-foreground">Detalle: {error}</p>
          <Button onClick={() => void retry()}>
            <RefreshCw /> Reintentar
          </Button>
        </div>
      </div>
    );
  }

  if (desktop === null) return <div className="h-dvh" />;

  const unit = `${fuel?.unit ?? "€/l"}${fuel?.average ? " de media" : ""}`;
  const filterCount = activeFilterCount(filters);
  const sortDisabled = (key: SortKey) =>
    (key === "distance" && !origin) || (key === "savings" && !tripSavings);

  const listHeader = (
    <div className="space-y-2 px-5 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          {summary ? (
            <>
              <p className="truncate text-sm font-semibold">
                {summary.count.toLocaleString("es-ES")} gasolineras{" "}
                <span className="font-normal text-muted-foreground">en el mapa</span>
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                Desde {formatPrice(summary.min)} · media {formatPrice(summary.avg)} {fuel?.unit}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{loading ? "Cargando precios oficiales…" : "Sin resultados en esta zona"}</p>
          )}
        </div>
        <select
          aria-label="Ordenar"
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          className="h-8 w-32 shrink-0 rounded-lg border bg-background px-2 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value} disabled={sortDisabled(s.value)}>
              {s.label}
              {sortDisabled(s.value) ? " (requiere ubicación)" : ""}
            </option>
          ))}
        </select>
      </div>
      {tripSavings && <TripNote trip={trip} />}
    </div>
  );

  const panelBody = (() => {
    if (!data || !fuel) return null;
    if (selected) {
      return (
        <StationDetail
          station={selected}
          fuels={data.fuels}
          choiceId={fuel.id}
          selectedFuelId={fuel.average ? null : choicePrice(selected.prices, fuel)?.fuelId}
          sourceLabel={formatSourceDate(data.status.sourceDate, data.status.source)}
          sourceDate={data.status.sourceDate}
          unchangedDays={data.unchanged[selected.id]}
          discount={discounts.find((d) => d.brand === brandIndexOf(stations).keyOf(selected.brand))}
          favorite={favoriteSet.has(selected.id)}
          compared={compare.ids.includes(selected.id)}
          now={now}
          onBack={closeDetail}
          onToggleFavorite={() => favorites.toggle(selected.id)}
          onToggleCompare={() => {
            if (!compare.ids.includes(selected.id) && compare.ids.length >= 4) notify("Máximo 4 gasolineras: se sustituye la más antigua");
            compare.toggle(selected.id);
          }}
        />
      );
    }
    if (filtersOpen) {
      return (
        <FiltersPanel
          filters={filters}
          stations={stations}
          fuel={fuel}
          hasOrigin={!!origin}
          trip={trip}
          onTripChange={setTrip}
          discounts={discounts}
          onDiscountsChange={setDiscounts}
          onChange={setFilters}
          onProvince={onProvince}
          onLocate={locate}
          onClose={() => setFiltersOpen(false)}
        />
      );
    }
    return null;
  })();

  const listBody =
    !data || !fuel ? (
      <ListSkeleton />
    ) : (
      <>
        {desktop && listHeader}
        {!desktop && tripSavings && (
          <div className="px-5 pt-3">
            <TripNote trip={trip} />
          </div>
        )}
        {sortedRows.length ? (
          <StationList
            key={listKey}
            rows={sortedRows}
            tiers={tiers}
            unit={unit}
            noteOf={noteOf}
            selectedId={selectedId}
            favorites={favoriteSet}
            unchanged={unchanged}
            tripSavings={tripSavings}
            now={now}
            onSelect={select}
            onHover={setHoveredId}
          />
        ) : (
          <EmptyState
            fuelLabel={fuel.average ? "gasolina 95 y diésel" : fuel.label}
            filtered={filterCount > 0}
            onClear={() => {
              setFilters(EMPTY_FILTERS);
            }}
          />
        )}
        <SourceNote quality={data.quality} />
      </>
    );

  const map = (
    <MapView
      ref={mapRef}
      rows={rows}
      tiers={mapTiers}
      selectedId={selectedId}
      hoveredId={hoveredId}
      place={place}
      onSelect={select}
      onBoundsChange={onBoundsChange}
    />
  );

  const compareStations = compare.ids.map((id) => byId.get(id)).filter((s) => s !== undefined);
  const dialogs = data && fuel && (
    <CompareDialog
      open={compareOpen}
      onOpenChange={setCompareOpen}
      stations={compareStations}
      fuels={data.fuels}
      selectedFuelId={fuel.average ? fuel.id : fuel.fuelIds[0]}
      onRemove={compare.toggle}
      onClear={compare.clear}
    />
  );

  const toastEl = toast && (
    <div
      role="status"
      className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-foreground px-4 py-2 text-sm text-background shadow-lg animate-in fade-in slide-in-from-bottom-2"
    >
      {toast}
    </div>
  );

  if (desktop === false) {
    const families = fuelGroups.flatMap((g) => g.all ?? []);
    const specificId = families.some((f) => f.id === fuel?.id) ? "" : fuel?.id;
    const notices = data && (
      <>
        <StaleBanner status={data.status} compact />
        <p className="px-5 pb-1 text-[11px] text-muted-foreground">
          <DataStatusInline status={data.status} />
        </p>
      </>
    );
    return (
      <div className="relative h-dvh overflow-hidden" style={{ "--sheet": SHEET_HEIGHT[snap === "half" ? "half" : "peek"] } as CSSProperties}>
        {map}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 space-y-2 p-3 short:right-auto short:w-96">
          <div className="pointer-events-auto flex gap-2">
            {data && <SearchBox key={searchKey} className="flex-1" stations={stations} onPlace={onPlace} onStation={select} />}
            <Button variant="outline" size="icon-lg" className="size-10 rounded-xl bg-background" onClick={locate} aria-label="Localizarme">
              <LocateFixed className={locating ? "animate-pulse" : ""} />
            </Button>
          </div>
          {data && fuel && (
            <div className="pointer-events-auto -mx-3 flex gap-1 overflow-x-auto px-3 pb-1 [scrollbar-width:none]">
              {families.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFuelId(f.id)}
                  aria-pressed={f.id === fuel.id}
                  className="h-9 shrink-0 rounded-full border bg-background px-2.5 text-xs font-medium shadow-xs aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"
                >
                  {f.label}
                </button>
              ))}
              <select
                aria-label="Elegir un tipo concreto"
                value={specificId}
                onChange={(e) => e.target.value && setFuelId(e.target.value)}
                className={`h-9 w-36 shrink-0 rounded-full border px-3 text-xs font-medium shadow-xs ${specificId ? "border-foreground bg-foreground text-background" : "bg-background"}`}
              >
                <option value="">Más tipos…</option>
                <FuelOptions groups={fuelGroups} />
              </select>
            </div>
          )}
        </div>
        <BottomSheet
          snap={snap}
          onSnap={setSnap}
          header={
            <div className="px-5 pt-2 pb-1">
              {data && !panelBody && summary && (
                <p className="text-sm">
                  <span className="font-semibold">{summary.count.toLocaleString("es-ES")} gasolineras</span>
                  <span className="text-muted-foreground"> · desde </span>
                  <span className="font-semibold tabular-nums">
                    {formatPrice(summary.min)} {unit}
                  </span>
                </p>
              )}
            </div>
          }
        >
          <PanelStack
            listRef={listRef}
            list={
              <>
                {data && (
                  <div className="flex items-center gap-1.5 px-5 pb-1.5">
                    <Button variant="outline" size="lg" className="px-2 text-[13px]" onClick={() => { setFiltersOpen(true); if (snap === "peek") setSnap("half"); }}>
                      <SlidersHorizontal /> Filtros{filterCount > 0 && ` (${filterCount})`}
                    </Button>
                    <Button variant="outline" size="lg" className="px-2 text-[13px]" onClick={() => setCompareOpen(true)}>
                      <GitCompareArrows /> Comparar{compare.ids.length > 0 && ` (${compare.ids.length})`}
                    </Button>
                    <select
                      aria-label="Ordenar"
                      value={sort}
                      onChange={(e) => setSort(e.target.value as SortKey)}
                      className="ml-auto h-9 min-w-0 rounded-lg border bg-background px-1 text-xs"
                    >
                      {SORTS.map((s) => (
                        <option key={s.value} value={s.value} disabled={sortDisabled(s.value)}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {notices}
                {listBody}
              </>
            }
            panel={
              panelBody && (
                <>
                  {notices}
                  {panelBody}
                </>
              )
            }
            panelKey={selected?.id ?? "filters"}
          />
        </BottomSheet>
        {!selected && !filtersOpen && (
          <button
            type="button"
            onClick={() => setSnap(snap === "full" ? "peek" : "full")}
            className="fixed bottom-[12.5rem] left-1/2 short:left-48 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg data-[full=true]:bottom-6"
            data-full={snap === "full"}
          >
            {snap === "full" ? <MapIcon className="size-4" /> : <List className="size-4" />}
            {snap === "full" ? "Mapa" : "Lista"}
          </button>
        )}
        {dialogs}
        {toastEl}
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="z-20 flex h-16 shrink-0 items-center gap-3 border-b bg-background px-4">
        <div className="w-[384px] shrink-0 max-xl:w-auto">
          <Logo />
        </div>
        {data ? (
          <SearchBox key={searchKey} className="min-w-0 max-w-md flex-1" stations={stations} onPlace={onPlace} onStation={select} />
        ) : (
          <div className="h-10 max-w-md flex-1 animate-pulse rounded-xl bg-muted" />
        )}
        {fuel && <FuelSelect groups={fuelGroups} value={fuel.id} onChange={setFuelId} />}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {data && <DataStatusBadge status={data.status} />}
          <Button
            variant={filtersOpen ? "secondary" : "outline"}
            size="lg"
            onClick={() => {
              closeDetail();
              setFiltersOpen((v) => !v);
            }}
            aria-pressed={filtersOpen}
            aria-label="Filtros"
          >
            <SlidersHorizontal /> <span className="max-2xl:hidden">Filtros</span>
            {filterCount > 0 && (
              <span className="rounded-full bg-foreground px-1.5 text-[11px] text-background">{filterCount}</span>
            )}
          </Button>
          <Button variant="outline" size="lg" onClick={() => setCompareOpen(true)} aria-label="Comparador y ahorro">
            <GitCompareArrows /> <span className="max-2xl:hidden">Comparar</span>
            {compare.ids.length > 0 && (
              <span className="rounded-full bg-foreground px-1.5 text-[11px] text-background">{compare.ids.length}</span>
            )}
          </Button>
          <Button size="lg" onClick={locate} aria-label="Localizarme">
            <LocateFixed className={locating ? "animate-pulse" : ""} /> Cerca de mí
          </Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[400px] shrink-0 flex-col border-r bg-background">
          {data && <StaleBanner status={data.status} />}
          <PanelStack listRef={listRef} list={listBody} panel={panelBody} panelKey={selected?.id ?? "filters"} />
        </aside>
        <main className="relative flex-1">
          {map}
          <Legend />
        </main>
      </div>
      {dialogs}
      {toastEl}
    </div>
  );
}

function PanelStack({
  listRef,
  list,
  panel,
  panelKey,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  list: ReactNode;
  panel: ReactNode;
  panelKey: string;
}) {
  return (
    <div className="relative min-h-0 flex-1">
      <div ref={listRef} className={`absolute inset-0 overflow-y-auto overscroll-contain ${panel ? "invisible" : ""}`}>
        {list}
      </div>
      {panel && (
        <div key={panelKey} className="absolute inset-0 overflow-y-auto overscroll-contain bg-background">
          {panel}
        </div>
      )}
    </div>
  );
}

function Logo() {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5" aria-label="Surtidor, inicio">
      <span className="flex size-8 items-center justify-center rounded-[10px] bg-foreground text-background">
        <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
          <path d="M12 2.5c3.6 4.4 6 7.9 6 11.1a6 6 0 1 1-12 0c0-3.2 2.4-6.7 6-11.1Z" />
        </svg>
      </span>
      <span className="leading-none">
        <span className="block text-[15px] font-semibold tracking-tight">Surtidor</span>
        <span className="block text-[11px] text-muted-foreground lg:max-2xl:hidden">Precios oficiales de carburantes</span>
      </span>
    </Link>
  );
}

function TripNote({ trip }: { trip: Trip }) {
  return (
    <p className="text-xs text-muted-foreground">
      Ahorro frente a la más cercana con precio actualizado, repostando {trip.amount.toLocaleString("es-ES")} L con un consumo de{" "}
      {trip.consumption.toLocaleString("es-ES")} L/100 km (ida y vuelta en línea recta)
    </p>
  );
}

function Legend() {
  return (
    <div className="pointer-events-none absolute bottom-4 left-4 rounded-xl border bg-background/95 px-3 py-2 max-xl:bottom-12 text-xs shadow-sm backdrop-blur">
      <div className="flex items-center gap-3">
        {(["low", "mid", "high"] as const).map((t) => (
          <span key={t} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: TIER_STYLE[t].fill }} />
            {TIER_STYLE[t].label}
          </span>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Relativo a las gasolineras visibles en el mapa</p>
    </div>
  );
}

function DataStatusInline({ status }: { status: DataStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`size-1.5 rounded-full ${status.stale ? "bg-amber-500" : "bg-emerald-500"}`} />
      Precios oficiales del {formatSourceDate(status.sourceDate, status.source)}{" "}
      {status.source === "daily" ? "(histórico diario)" : "(hora peninsular)"}
    </span>
  );
}

function EmptyState({ fuelLabel, filtered, onClear }: { fuelLabel: string; filtered: boolean; onClear: () => void }) {
  return (
    <div className="px-6 py-12 text-center">
      <p className="text-sm font-medium">No hay gasolineras con {fuelLabel} en esta zona</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {filtered ? "Prueba a quitar algún filtro o alejar el mapa." : "Aleja el mapa o busca otra localidad."}
      </p>
      {filtered && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onClear}>
          Quitar filtros
        </Button>
      )}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-1 px-5 py-4" aria-busy="true" aria-label="Cargando">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          <div className="size-2.5 rounded-full bg-muted" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-1/3 animate-pulse rounded bg-muted" />
            <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
          </div>
          <div className="h-5 w-12 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}

function SourceNote({ quality }: { quality: { received: number; kept: number; invalidCoords: string[] } }) {
  return (
    <p className="border-t px-5 py-4 text-[11px] leading-relaxed text-muted-foreground">
      Fuente: Ministerio para la Transición Ecológica y el Reto Demográfico (datos abiertos).{" "}
      {quality.kept.toLocaleString("es-ES")} estaciones; {quality.invalidCoords.length} sin coordenadas válidas no
      aparecen en el mapa. Precios con IVA en €/litro (gases en €/kg).{" "}
      <Link className="underline underline-offset-2" href="/gasolineras">
        Gasolineras por provincia
      </Link>
    </p>
  );
}
