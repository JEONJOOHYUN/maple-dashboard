"use client";

import { useSyncExternalStore } from "react";
import { kstDate, weekId } from "./kst.ts";

// Shared clock that ticks every 30 s. The server snapshot is 0 so time-dependent text renders on the client only.
let now = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach((l) => l());
    }, 30_000);
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

const read = () => (now === 0 ? (now = Date.now()) : now);

/** Current time in ms, or 0 during server render / before hydration. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, read, () => 0);
}

/**
 * Today's KST date ("2026-12-06"), or kstDate(0) during server render / before hydration (what `kstDate(useNow())`
 * gave). It rides the same 30 s clock, so it turns at the same tick as before, but a string snapshot only re-renders
 * when the day itself changes (useSyncExternalStore compares snapshots), not on every tick.
 */
export function useToday(): string {
  return useSyncExternalStore(subscribe, () => kstDate(read()), () => kstDate(0));
}

/** The boss week's id (lib/kst.ts weekId), re-rendering only when the week turns; weekId(0) before hydration. */
export function useWeek(): string {
  return useSyncExternalStore(subscribe, () => weekId(read()), () => weekId(0));
}

const never = () => () => {};

/** False during server render and hydration, true after: changes once, unlike `useNow() > 0`. */
export function useHydrated(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}
