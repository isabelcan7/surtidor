import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Metadata } from "next";
import { OG_SIZE } from "@/components/seo/og-card";
import type { StationsPayload } from "@/components/explorer/types";
import type { Snapshot } from "@/lib/normalize";
import { municipalities, provinces } from "./places";
import type { DataStatus } from "./station-store";

export const DATA_DIR = "public/datos";

let loaded: Promise<{ snapshot: Snapshot; status: DataStatus }> | undefined;

export function loadStations() {
  loaded ??= readFile(path.join(process.cwd(), DATA_DIR, "estaciones.json"), "utf8").then(
    (text) => {
      const { status, fuels, quality, stations } = JSON.parse(text) as StationsPayload;
      return { snapshot: { sourceDate: status.sourceDate, fuels, quality, stations }, status };
    },
    () => {
      throw new Error(`No hay datos en ${DATA_DIR}: ejecuta "npm run datos" antes de "npm run build".`);
    },
  );
  return loaded;
}

export function openGraph(title: string, description: string, url: string, image?: string): Metadata["openGraph"] {
  const images = image ? [{ url: image, ...OG_SIZE }] : undefined;
  return { type: "website", locale: "es_ES", siteName: "Surtidor", title, description, url, images };
}

export async function provinceParams() {
  const { snapshot } = await loadStations();
  return provinces(snapshot.stations).map((p) => ({ provincia: p.slug }));
}

export async function townParams() {
  const { snapshot } = await loadStations();
  return provinces(snapshot.stations).flatMap((p) =>
    municipalities(p).map((m) => ({ provincia: p.slug, municipio: m.slug })),
  );
}
