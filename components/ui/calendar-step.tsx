import type { ReactNode } from "react";

// What the site's calendars share (강화 기록 · 내 수익): weeks start on Sunday, months are stepped with one button.

export const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "2026-11" moved by `n` months. */
export const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const k = y * 12 + (m - 1) + n;
  return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`;
};

/**
 * The ‹ › of a calendar's title. Where it can go no further it is `aria-disabled`, not `disabled`: the press that
 * brings the last month would otherwise take keyboard focus away from the button under it.
 */
export function Step({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className="relative flex size-8 items-center justify-center tile-sm outline-none after:absolute after:-inset-1 hover:bg-muted focus-visible:ring-3 focus-visible:ring-focus aria-disabled:pointer-events-none aria-disabled:opacity-50"
    >
      {children}
    </button>
  );
}
