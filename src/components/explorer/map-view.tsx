"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { ExpressionSpecification, GeoJSONSource, LngLat, Map as MapLibreMap, Marker, Popup } from "maplibre-gl";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import type { Bounds } from "@/lib/geo";
import type { Row, Tiers } from "@/lib/query";
import { formatPrice } from "@/lib/format";
import { TIER_STYLE } from "./tier";
import type { Place } from "./types";
import { BASE_PATH } from "@/lib/utils";

type FocusOptions = { detail?: boolean; returnable?: boolean };
type ReturnView = { center: LngLat; zoom: number; keepList: boolean; returning: boolean };

export type MapHandle = {
  focus: (lat: number, lon: number, zoom?: number, options?: FocusOptions) => void;
  back: () => void;
  fit: (bounds: Bounds) => void;
};

type Props = {
  rows: Row[];
  tiers: Tiers | null;
  selectedId: string | null;
  hoveredId: string | null;
  place: Place | null;
  onSelect: (id: string | null) => void;
  onBoundsChange: (bounds: Bounds, keepList: boolean) => void;
  ref?: Ref<MapHandle>;
};

const MAP_HINT_ID = "map-keyboard-hint";
const STYLE_URL = process.env.NEXT_PUBLIC_MAP_STYLE_URL || "https://tiles.openfreemap.org/styles/positron";
const WORKER_URL = `${BASE_PATH}/maplibre/maplibre-gl-worker.js`;
const SPAIN: [[number, number], [number, number]] = [
  [-9.8, 35.7],
  [4.5, 43.9],
];
const PRICE_TEXT: ExpressionSpecification = [
  "number-format",
  ["get", "p"],
  { locale: "es-ES", "min-fraction-digits": 3, "max-fraction-digits": 3 },
];
const EPSILON = 0.0005;
const SIDE_PANEL = 384;
const MOBILE_CONTROLS = 110;
const MOBILE_SHEET = 152;
const HALF_SHEET = 0.52;

function coveredEdges(el: HTMLElement, detail = false) {
  const free = { top: 0, bottom: 0, left: 0, right: 0 };
  if (window.matchMedia("(min-width: 1024px)").matches) return free;
  if (window.matchMedia("(orientation: landscape) and (max-height: 500px)").matches) return { ...free, left: SIDE_PANEL };
  return { ...free, top: MOBILE_CONTROLS, bottom: detail ? el.clientHeight * HALF_SHEET : MOBILE_SHEET };
}

function centerOffset(el: HTMLElement, detail = false): [number, number] {
  const { top, bottom, left, right } = coveredEdges(el, detail);
  return [(left - right) / 2, (top - bottom) / 2];
}

function paddingFor(el: HTMLElement, margin: number) {
  const { top, bottom, left, right } = coveredEdges(el);
  return { top: top + margin, bottom: bottom + margin, left: left + margin, right: right + margin };
}

function viewOf(map: MapLibreMap): ReturnView {
  return { center: map.getCenter(), zoom: map.getZoom(), keepList: true, returning: false };
}

function pillImage(fill: string, ratio = 2) {
  const w = 40;
  const h = 24;
  const r = 9;
  const canvas = document.createElement("canvas");
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(ratio, ratio);
  ctx.beginPath();
  ctx.roundRect(1, 1, w - 2, h - 2, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  return {
    data: ctx.getImageData(0, 0, canvas.width, canvas.height),
    options: {
      pixelRatio: ratio,
      stretchX: [[r * ratio, (w - r) * ratio]] as [number, number][],
      stretchY: [[r * ratio, (h - r) * ratio]] as [number, number][],
      content: [7 * ratio, 4 * ratio, (w - 7) * ratio, (h - 4) * ratio] as [number, number, number, number],
    },
  };
}

function tierStep(tiers: Tiers | null, outputs: Record<"low" | "mid" | "high" | "none", string>) {
  if (!tiers) return outputs.none;
  const p: ExpressionSpecification = ["get", "p"];
  if (tiers.high <= tiers.low + EPSILON) {
    return ["step", p, outputs.low, tiers.low + EPSILON, outputs.high] as ExpressionSpecification;
  }
  return ["step", p, outputs.low, tiers.low + EPSILON, outputs.mid, tiers.high, outputs.high] as ExpressionSpecification;
}

function toGeoJSON(rows: Row[]): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const r of rows) {
    if (r.station.lat === null || r.station.lon === null) continue;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [r.station.lon, r.station.lat] },
      properties: { id: r.station.id, p: r.price, b: r.station.brand },
    });
  }
  return { type: "FeatureCollection", features };
}

export function MapView({ rows, tiers, selectedId, hoveredId, place, onSelect, onBoundsChange, ref }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const readyRef = useRef(false);
  const latest = useRef({ rows, tiers, selectedId, hoveredId, onSelect, onBoundsChange });
  useEffect(() => {
    latest.current = { rows, tiers, selectedId, hoveredId, onSelect, onBoundsChange };
  });
  const pendingFocus = useRef<({ lat: number; lon: number; zoom: number } & FocusOptions) | null>(null);
  const returnView = useRef<ReturnView | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const libRef = useRef<typeof import("maplibre-gl") | null>(null);

  const emitBounds = (map: MapLibreMap) => {
    const view = returnView.current;
    if (view?.returning) returnView.current = null;
    const b = map.getBounds();
    latest.current.onBoundsChange(
      { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() },
      view?.keepList ?? false,
    );
  };

  useImperativeHandle(ref, () => ({
    focus(lat, lon, zoom = 14, { detail, returnable } = {}) {
      const map = mapRef.current;
      if (!map || !readyRef.current) {
        pendingFocus.current = { lat, lon, zoom, detail, returnable };
        return;
      }
      if (returnView.current) returnView.current.returning = false;
      map.stop();
      returnView.current = returnable ? (returnView.current ?? viewOf(map)) : null;
      const { clientWidth, clientHeight } = map.getContainer();
      const covered = coveredEdges(map.getContainer(), detail);
      const { x, y } = map.project([lon, lat]);
      const inView =
        x > covered.left && x < clientWidth - covered.right && y > covered.top && y < clientHeight - covered.bottom;
      if (inView && map.getZoom() >= zoom - 1) {
        if (!returnable) emitBounds(map);
        return;
      }
      map.flyTo({
        center: [lon, lat],
        zoom: Math.max(zoom, map.getZoom()),
        offset: centerOffset(map.getContainer(), detail),
        speed: 1.6,
      });
    },
    back() {
      const view = returnView.current;
      pendingFocus.current = null;
      if (!view) return;
      view.returning = true;
      mapRef.current?.flyTo({ center: view.center, zoom: view.zoom, speed: 1.6 });
    },
    fit(b) {
      returnView.current = null;
      const map = mapRef.current;
      map?.fitBounds(
        [
          [b.west, b.south],
          [b.east, b.north],
        ],
        { padding: paddingFor(map.getContainer(), 48), maxZoom: 14, duration: 900 },
      );
    },
  }));

  useEffect(() => {
    let cancelled = false;
    let popup: Popup | null = null;

    (async () => {
      const maplibregl = await import("maplibre-gl");
      if (cancelled || !container.current) return;
      libRef.current = maplibregl;
      maplibregl.setWorkerUrl(WORKER_URL);
      const map = new maplibregl.Map({
        container: container.current,
        style: STYLE_URL,
        bounds: SPAIN,
        fitBoundsOptions: {
          padding: paddingFor(container.current, 12),
        },
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
        locale: {
          "Map.Title": "Mapa de gasolineras",
          "NavigationControl.ZoomIn": "Acercar",
          "NavigationControl.ZoomOut": "Alejar",
          "AttributionControl.ToggleAttribution": "Mostrar u ocultar créditos del mapa",
          "Popup.Close": "Cerrar",
        },
      });
      map.getCanvas().setAttribute("aria-describedby", MAP_HINT_ID);
      mapRef.current = map;
      map.touchZoomRotate.disableRotation();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
      popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, className: "station-tooltip" });

      map.on("load", () => {
        for (const [name, style] of Object.entries(TIER_STYLE)) {
          const img = pillImage(style.fill);
          map.addImage(`pill-${name}`, img.data, img.options);
        }
        const dark = pillImage("#0a0a0a");
        map.addImage("pill-active", dark.data, dark.options);

        map.addSource("stations", {
          type: "geojson",
          data: toGeoJSON(latest.current.rows),
          cluster: true,
          clusterMaxZoom: 10,
          clusterRadius: 56,
          clusterProperties: { min: ["min", ["get", "p"]] },
        });

        map.addLayer({
          id: "cluster",
          type: "circle",
          source: "stations",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": "#0a0a0a",
            "circle-opacity": 0.88,
            "circle-radius": ["step", ["get", "point_count"], 15, 50, 19, 250, 24, 1000, 30],
            "circle-stroke-width": 2,
            "circle-stroke-color": "#ffffff",
          },
        });
        map.addLayer({
          id: "cluster-count",
          type: "symbol",
          source: "stations",
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-font": ["Noto Sans Bold"],
            "text-size": 12,
            "text-allow-overlap": true,
          },
          paint: { "text-color": "#ffffff" },
        });
        map.addLayer({
          id: "cluster-min",
          type: "symbol",
          source: "stations",
          filter: ["has", "point_count"],
          layout: {
            "text-field": [
              "concat",
              "desde ",
              ["number-format", ["get", "min"], { locale: "es-ES", "min-fraction-digits": 3, "max-fraction-digits": 3 }],
            ],
            "text-font": ["Noto Sans Bold"],
            "text-size": 11,
            "text-offset": [
              "step",
              ["get", "point_count"],
              ["literal", [0, 2.3]],
              50,
              ["literal", [0, 2.7]],
              250,
              ["literal", [0, 3.1]],
              1000,
              ["literal", [0, 3.7]],
            ],
          },
          paint: { "text-color": TIER_STYLE.low.fill, "text-halo-color": "#ffffff", "text-halo-width": 1.6 },
        });
        map.addLayer({
          id: "point-dot",
          type: "circle",
          source: "stations",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-radius": 4,
            "circle-color": tierStep(latest.current.tiers, {
              low: TIER_STYLE.low.fill,
              mid: TIER_STYLE.mid.fill,
              high: TIER_STYLE.high.fill,
              none: TIER_STYLE.none.fill,
            }),
            "circle-stroke-width": 1.5,
            "circle-stroke-color": "#ffffff",
          },
        });
        map.addLayer({
          id: "point-pill",
          type: "symbol",
          source: "stations",
          filter: ["!", ["has", "point_count"]],
          layout: {
            "icon-image": tierStep(latest.current.tiers, {
              low: "pill-low",
              mid: "pill-mid",
              high: "pill-high",
              none: "pill-none",
            }),
            "icon-text-fit": "both",
            "text-field": PRICE_TEXT,
            "text-font": ["Noto Sans Bold"],
            "text-size": 12,
            "symbol-sort-key": ["get", "p"],
            "icon-padding": 1,
          },
          paint: {
            "text-color": tierStep(latest.current.tiers, {
              low: TIER_STYLE.low.text,
              mid: TIER_STYLE.mid.text,
              high: TIER_STYLE.high.text,
              none: TIER_STYLE.none.text,
            }),
          },
        });
        for (const id of ["point-hover", "point-selected"]) {
          map.addLayer({
            id,
            type: "symbol",
            source: "stations",
            filter: ["==", ["get", "id"], ""],
            layout: {
              "icon-image": "pill-active",
              "icon-text-fit": "both",
              "text-field": PRICE_TEXT,
              "text-font": ["Noto Sans Bold"],
              "text-size": id === "point-selected" ? 14 : 12,
              "icon-allow-overlap": true,
              "text-allow-overlap": true,
            },
            paint: { "text-color": "#ffffff" },
          });
        }

        readyRef.current = true;
        syncHighlight(map, latest.current.selectedId, latest.current.hoveredId);
        const pending = pendingFocus.current;
        pendingFocus.current = null;
        if (pending) {
          if (pending.returnable) {
            emitBounds(map);
            returnView.current = viewOf(map);
          }
          map.easeTo({
            center: [pending.lon, pending.lat],
            zoom: pending.zoom,
            offset: centerOffset(map.getContainer(), pending.detail),
            duration: 0,
          });
        }
        emitBounds(map);
      });

      map.on("moveend", () => emitBounds(map));
      map.on("resize", () => {
        if (returnView.current) returnView.current.keepList = false;
      });
      map.on("movestart", (e) => {
        if (e.originalEvent) returnView.current = null;
      });

      const pointLayers = ["point-pill", "point-dot", "point-selected", "point-hover"];
      for (const layer of pointLayers) {
        map.on("mouseenter", layer, (e) => {
          map.getCanvas().style.cursor = "pointer";
          const f = e.features?.[0];
          if (!f || f.geometry.type !== "Point") return;
          const { b, p } = f.properties as { b: string; p: number };
          const el = document.createElement("div");
          const name = document.createElement("div");
          name.className = "station-tooltip-name";
          name.textContent = b || "Gasolinera";
          const price = document.createElement("div");
          price.className = "station-tooltip-price";
          price.textContent = `${formatPrice(p)} €`;
          el.append(name, price);
          popup!.setLngLat(f.geometry.coordinates as [number, number]).setDOMContent(el).addTo(map);
        });
        map.on("mouseleave", layer, () => {
          map.getCanvas().style.cursor = "";
          popup!.remove();
        });
        map.on("click", layer, (e) => {
          const id = e.features?.[0]?.properties?.id;
          if (id) latest.current.onSelect(String(id));
        });
      }
      map.on("mouseenter", "cluster", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "cluster", () => (map.getCanvas().style.cursor = ""));
      map.on("click", "cluster", async (e) => {
        const f = e.features?.[0];
        if (!f || f.geometry.type !== "Point") return;
        returnView.current = null;
        const source = map.getSource("stations") as GeoJSONSource;
        const zoom = await source.getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: f.geometry.coordinates as [number, number], zoom: zoom + 0.5 });
      });
    })();

    return () => {
      cancelled = true;
      popup?.remove();
      mapRef.current?.remove();
      mapRef.current = null;
      readyRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    (map.getSource("stations") as GeoJSONSource | undefined)?.setData(toGeoJSON(rows));
  }, [rows]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    map.setLayoutProperty(
      "point-pill",
      "icon-image",
      tierStep(tiers, { low: "pill-low", mid: "pill-mid", high: "pill-high", none: "pill-none" }),
    );
    map.setPaintProperty(
      "point-pill",
      "text-color",
      tierStep(tiers, {
        low: TIER_STYLE.low.text,
        mid: TIER_STYLE.mid.text,
        high: TIER_STYLE.high.text,
        none: TIER_STYLE.none.text,
      }),
    );
    map.setPaintProperty(
      "point-dot",
      "circle-color",
      tierStep(tiers, {
        low: TIER_STYLE.low.fill,
        mid: TIER_STYLE.mid.fill,
        high: TIER_STYLE.high.fill,
        none: TIER_STYLE.none.fill,
      }),
    );
  }, [tiers]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && readyRef.current) syncHighlight(map, selectedId, hoveredId);
  }, [selectedId, hoveredId]);

  useEffect(() => {
    const lib = libRef.current;
    const map = mapRef.current;
    markerRef.current?.remove();
    markerRef.current = null;
    if (!lib || !map || !place) return;
    const el = document.createElement("div");
    el.className = place.kind === "user" ? "user-location-dot" : "search-place-pin";
    el.setAttribute("aria-label", place.label);
    markerRef.current = new lib.Marker({ element: el, anchor: place.kind === "user" ? "center" : "bottom" })
      .setLngLat([place.lon, place.lat])
      .addTo(map);
  }, [place]);

  return (
    <div className="absolute inset-0">
      <p id={MAP_HINT_ID} className="sr-only">
        Con el teclado, recorre las gasolineras desde la lista: cada una se resalta en el mapa. En el mapa, las flechas
        lo desplazan y las teclas más y menos cambian el zoom.
      </p>
      <div ref={container} className="h-full w-full" />
    </div>
  );
}

function syncHighlight(map: MapLibreMap, selectedId: string | null, hoveredId: string | null) {
  map.setFilter("point-selected", ["==", ["get", "id"], selectedId ?? ""]);
  map.setFilter("point-hover", ["==", ["get", "id"], hoveredId && hoveredId !== selectedId ? hoveredId : ""]);
}
