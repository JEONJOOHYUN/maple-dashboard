"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

// Per-browser state in localStorage (guests' own numbers), or per tab in sessionStorage (what a screen was showing,
// to come back to). Server render and private windows fall back to the initial value; every read and write is
// wrapped because storage can throw.
const EVENT = "maple-stored-change";
export type StoreArea = "local" | "session";
const memory = new Map<string, string>();
/** Keys whose last write went to memory (storage full or blocked); reads must use memory too. */
const inMemory = new Set<string>();
const storage = (area: StoreArea) => (area === "session" ? window.sessionStorage : window.localStorage);

function read(key: string, area: StoreArea): string | null {
  const slot = `${area}:${key}`;
  if (inMemory.has(slot)) return memory.get(slot) ?? null;
  try {
    return storage(area).getItem(key);
  } catch {
    return memory.get(slot) ?? null;
  }
}

function write(key: string, value: string, area: StoreArea) {
  const slot = `${area}:${key}`;
  try {
    storage(area).setItem(key, value);
    inMemory.delete(slot);
  } catch {
    memory.set(slot, value);
    inMemory.add(slot);
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: key }));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Whether a parsed value has the shape a caller expects. */
export type StoredCheck<T> = (value: unknown) => value is T;

/**
 * The stored text as a value: `initial` when there is none, it is not JSON, or it fails `valid` (a value broken by
 * hand, by an older build or by another page with the same key must not reach code that trusts its shape).
 */
export function parseStored<T>(raw: string | null, initial: T, valid?: StoredCheck<T>): T {
  if (raw === null) return initial;
  try {
    const parsed: unknown = JSON.parse(raw);
    return !valid || valid(parsed) ? (parsed as T) : initial;
  } catch {
    return initial;
  }
}

/**
 * [value, set] backed by localStorage (or this tab's sessionStorage) under `key` (JSON). `valid` = the shape the
 * value must have; without it what is stored is taken as it is.
 */
export function useStored<T>(key: string, initial: T, area: StoreArea = "local", valid?: StoredCheck<T>): [T, (next: T | ((prev: T) => T)) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key, area),
    () => null
  );
  // `initial` and `valid` are fresh each render; only the stored text matters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo<T>(() => parseStored(raw, initial, valid), [raw]);
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const prev = parseStored(read(key, area), initial, valid);
      const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      write(key, JSON.stringify(resolved), area);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, area]
  );
  return [value, set];
}
