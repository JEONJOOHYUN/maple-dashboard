import { useCallback, useEffect, useRef, useState } from "react";

/** How long a copy button shows what it did ("복사됨", "복사 실패") before it turns back. */
export const FLASH_MS = 1600;

/** Puts `text` on the clipboard. False when the clipboard is blocked (permissions, insecure origin, some in-app browsers). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Copies `n` as a plain whole number ("1234567", no commas): the text people paste into the game's meso field.
 * toLocaleString keeps every digit where String() turns 1e21 and up into "1e+21". False when the clipboard is
 * blocked (permissions, insecure origin).
 */
export async function copyWhole(n: number): Promise<boolean> {
  return copyText(Math.round(n).toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 0 }));
}

/**
 * A state that is on for `ms` after `flash(value)` and then back to null: what a copy button shows after a press. A
 * second press restarts the time rather than being cut short by the first one's.
 */
export function useFlash<T = true>(ms = FLASH_MS): [T | null, (value: T) => void] {
  const [value, setValue] = useState<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const flash = useCallback(
    (next: T) => {
      clearTimeout(timer.current);
      setValue(next);
      timer.current = setTimeout(() => setValue(null), ms);
    },
    [ms]
  );
  return [value, flash];
}
