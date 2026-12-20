"use client";

import { useCallback, useEffect, useState } from "react";
import { BASE_PATH } from "@/lib/utils";
import type { StationsPayload } from "./types";

const POLL_MS = 10 * 60_000;
const STALE_AFTER_MS = 3 * 60 * 60_000;

async function fetchStations(): Promise<StationsPayload> {
  const res = await fetch(`${BASE_PATH}/datos/estaciones.json`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Error ${res.status}`);
  const body: StationsPayload = await res.json();
  if (Date.now() - Date.parse(body.status.sourceDate) > STALE_AFTER_MS) body.status.stale = true;
  return body;
}

export function useStations() {
  const [data, setData] = useState<StationsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const run = () =>
      fetchStations()
        .then(
          (body) => {
            if (!active) return;
            setData(body);
            setError(null);
          },
          (e: Error) => active && setError(e.message || "No se pudieron cargar los datos"),
        )
        .finally(() => active && setLoading(false));
    run();
    const id = setInterval(() => document.visibilityState === "visible" && run(), POLL_MS);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setLoading(true);
    setAttempt((n) => n + 1);
  }, []);

  return { data, error, loading, retry };
}
