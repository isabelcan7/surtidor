"use client";

import { Fuel, Loader2, MapPin, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { titleCase } from "@/lib/format";
import type { Station } from "@/lib/normalize";
import type { Place } from "./types";

const GEOCODER = "https://www.cartociudad.es/geocoder/api/geocoder";

type Candidate = { id: string; type: string; address: string; muni: string | null; province: string | null; portalNumber?: number | null };

type Option =
  | { kind: "station"; station: Station }
  | { kind: "place"; candidate: Candidate };

const ZOOM_BY_TYPE: Record<string, number> = {
  callejero: 15,
  portal: 16,
  Codpost: 13,
  poblacion: 13,
  Municipio: 12,
  municipio: 12,
  provincia: 9,
  toponimo: 13,
  carretera: 12,
};

type Props = {
  stations: Station[];
  onPlace: (place: Place, zoom: number) => void;
  onStation: (id: string) => void;
  className?: string;
};

function normalizeText(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function SearchBox({ stations, onPlace, onStation, className }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const listId = useId();
  const abortRef = useRef<AbortController | null>(null);

  const stationMatches = useMemo(() => {
    const q = normalizeText(query.trim());
    if (q.length < 3) return [];
    const out: Station[] = [];
    for (const s of stations) {
      if (normalizeText(`${s.brand} ${s.address}`).includes(q)) out.push(s);
      if (out.length >= 4) break;
    }
    return out;
  }, [query, stations]);

  useEffect(() => {
    const q = query.trim();
    abortRef.current?.abort();
    if (q.length < 2) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`${GEOCODER}/candidates?q=${encodeURIComponent(q)}&limit=6`, { signal: controller.signal });
        if (!res.ok) throw new Error();
        setCandidates((await res.json()) as Candidate[]);
        setError(null);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError("El buscador de direcciones no responde ahora mismo");
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const visibleCandidates = query.trim().length >= 2 ? candidates : [];
  const options: Option[] = [
    ...visibleCandidates.map((candidate) => ({ kind: "place" as const, candidate })),
    ...stationMatches.map((station) => ({ kind: "station" as const, station })),
  ];

  async function choose(option: Option) {
    setOpen(false);
    if (option.kind === "station") {
      setQuery(option.station.brand);
      onStation(option.station.id);
      return;
    }
    const c = option.candidate;
    setQuery(c.address);
    try {
      const params = new URLSearchParams({ id: c.id, type: c.type });
      if (c.portalNumber) params.set("portal", String(c.portalNumber));
      const res = await fetch(`${GEOCODER}/find?${params}`);
      const found = await res.json();
      if (!found?.lat || !found?.lng) throw new Error();
      onPlace({ label: c.address, lat: found.lat, lon: found.lng, kind: "search" }, ZOOM_BY_TYPE[c.type] ?? 13);
      setError(null);
    } catch {
      setError("No se pudo localizar ese resultado");
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!options.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a - 1 + options.length) % options.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      void choose(options[Math.min(active, options.length - 1)]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const showList = open && query.trim().length >= 2 && (options.length > 0 || loading || error);

  return (
    <div className={`relative ${className ?? ""}`}>
      <div className="flex h-10 items-center gap-2 rounded-xl border bg-background px-3 shadow-xs transition-shadow focus-within:ring-3 focus-within:ring-ring/40">
        {loading ? (
          <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
        ) : (
          <Search className="size-4 shrink-0 text-muted-foreground" />
        )}
        <input
          role="combobox"
          aria-expanded={!!showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label="Buscar localidad, código postal, dirección o gasolinera"
          placeholder="Localidad, código postal, dirección…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="text-muted-foreground hover:text-foreground"
            aria-label="Borrar búsqueda"
          >
            <X className="size-4" />
          </button>
        )}
      </div>
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-12 z-50 max-h-96 overflow-auto rounded-xl border bg-popover p-1 shadow-lg"
        >
          {error && <li className="px-3 py-2 text-xs text-muted-foreground">{error}</li>}
          {options.map((o, i) => (
            <li
              key={o.kind === "place" ? `p-${o.candidate.type}-${o.candidate.id}` : `s-${o.station.id}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                void choose(o);
              }}
              onMouseEnter={() => setActive(i)}
              className="flex cursor-pointer items-start gap-2.5 rounded-lg px-3 py-2 text-sm aria-selected:bg-muted"
            >
              {o.kind === "place" ? (
                <>
                  <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0">
                    <span className="block truncate">{titleCase(o.candidate.address)}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[o.candidate.muni, o.candidate.province].filter(Boolean).join(", ") || o.candidate.type}
                    </span>
                  </span>
                </>
              ) : (
                <>
                  <Fuel className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{o.station.brand}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {titleCase(o.station.address)} · {titleCase(o.station.municipality)}
                    </span>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
