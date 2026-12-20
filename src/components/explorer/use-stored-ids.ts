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

export function useStoredValue(key: string) {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key),
    () => null,
  );
  const store = useCallback(
    (value: string | null) => {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      listeners.forEach((l) => l());
    },
    [key],
  );
  return [raw, store] as const;
}

export function useStoredIds(key: string, max = Infinity) {
  const [raw, store] = useStoredValue(key);
  const ids = useMemo(() => parse(raw).slice(0, max), [raw, max]);

  const write = useCallback((next: string[]) => store(next.length ? JSON.stringify(next) : null), [store]);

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
