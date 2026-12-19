"use client";

import { useCallback, useEffect, useState } from "react";
import type { StationsPayload } from "./types";

const POLL_MS = 10 * 60_000;

async function fetchStations(): Promise<StationsPayload> {
  const res = await fetch("/api/stations");
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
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
