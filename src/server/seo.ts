import type { Metadata } from "next";
import { stationStore } from "./station-store";

export const SEO_LOAD_TIMEOUT_MS = 20_000;

export function loadStations(timeoutMs = SEO_LOAD_TIMEOUT_MS) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Tiempo de espera agotado")), timeoutMs);
  });
  return Promise.race([stationStore.get(), timeout])
    .catch(() => null)
    .finally(() => clearTimeout(timer));
}

export function openGraph(title: string, description: string, url: string): Metadata["openGraph"] {
  return { type: "website", locale: "es_ES", siteName: "Surtidor", title, description, url };
}
