import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { type DataStatus, stationStore } from "./station-store";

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

export function createSeoRefresher(revalidate: () => void) {
  let lastKey: string | null = null;
  return (status: DataStatus) => {
    const key = `${status.source}|${status.sourceDate}|${status.stale}`;
    if (key === lastKey) return;
    lastKey = key;
    revalidate();
  };
}

export const refreshSeoPages = createSeoRefresher(() => revalidatePath("/gasolineras", "layout"));
