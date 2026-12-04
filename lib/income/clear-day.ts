// Which day a boss was cleared on. The scheduler only says "cleared" for the week (or month); asked for a past day
// it gives that day's state (NEXON keeps 14), and once cleared a boss stays cleared until the reset. So the day is
// the first one whose state has it cleared, found by halving the days it can have been on: a week takes at most
// three calls for a character, and one day's answer narrows every boss of that character at once.
import { addDays, dayStart } from "../enhance/kst.ts";

const DAY_MS = 86_400_000;
const daysApart = (from: string, to: string) => Math.round((dayStart(to) - dayStart(from)) / DAY_MS);

/**
 * The days a clear can have been on: `lo` … `hi`, cleared by the end of `hi` for sure.
 * open = it may also have been before `lo` (a monthly boss, when the month began before the days NEXON still answers for).
 * lost = it was before `lo`: the day cannot be known any more.
 */
export type Span = { lo: string; hi: string; open?: boolean; lost?: boolean };

/** A span to start from. An open one that is a single day cannot be told from "before it": lost. */
export const spanOf = (lo: string, hi: string, open = false): Span => (open ? (lo >= hi ? { lo, hi, lost: true } : { lo, hi, open }) : { lo, hi });

/** Nothing left to ask for this one: the day is known (`lo`), or cannot be. */
export const settled = (s: Span): boolean => !!s.lost || (!s.open && s.lo >= s.hi);
/** The day found, or null (not settled yet, or lost). */
export const dayOf = (s: Span): string | null => (settled(s) && !s.lost ? s.lo : null);

/**
 * The day to ask for next, or null when every span is settled. An open span asks for its first day (cleared by
 * then = before the days we can see); otherwise the middle of the first unsettled span.
 */
export function probeDay(spans: readonly Span[]): string | null {
  const s = spans.find((x) => !settled(x));
  if (!s) return null;
  if (s.open) return s.lo;
  // Among lo … hi − 1: the state of `hi` is already known (cleared).
  return addDays(s.lo, Math.floor((daysApart(s.lo, s.hi) - 1) / 2));
}

/** A span after learning whether the boss was cleared by the end of `day`. */
export function narrow(s: Span, day: string, cleared: boolean): Span {
  if (settled(s) || day >= s.hi) return s;
  if (day < s.lo) return s;
  if (cleared) return s.open && day === s.lo ? { ...s, lost: true } : { ...s, hi: day };
  // Not cleared by then: not before then either.
  return { lo: addDays(day, 1), hi: s.hi };
}
