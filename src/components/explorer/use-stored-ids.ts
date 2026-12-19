"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function parse(raw: string | null): string[] {
  try {
    const value = JSON.parse(raw ?? "[]");
    return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function useStoredIds(key: string, max = Infinity) {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key),
    () => null,
  );
  const ids = useMemo(() => parse(raw).slice(0, max), [raw, max]);

  const write = useCallback(
    (next: string[]) => {
      if (next.length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      listeners.forEach((l) => l());
    },
    [key],
  );

  const toggle = useCallback(
    (id: string) => {
      const current = parse(localStorage.getItem(key));
      write(current.includes(id) ? current.filter((x) => x !== id) : [...current, id].slice(-max));
    },
    [key, max, write],
  );

  const clear = useCallback(() => write([]), [write]);

  return { ids, toggle, clear };
}
