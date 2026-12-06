// Weekdays as every screen of the site writes them: weeks start on Sunday (일 ~ 토), days are "YYYY-MM-DD" read as
// calendar dates (UTC, so the weekday never moves with the browser's time zone).

export const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** 0 = Sunday … 6 = Saturday of "2026-11-25". */
export const weekdayOf = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay();

/** "수" of "2026-11-25". */
export const weekdayLetter = (day: string): string => WEEKDAYS[weekdayOf(day)];

// The two ways the site writes a day, read off the "YYYY-MM-DD" text itself (a KST day, or a time starting with
// one): no Date in between, so the browser's time zone never moves them. One copy, so every screen writes them alike.

/** "11/19" of "2026-11-19" (or of a time starting with it): calendars' best days, "as of" lines. */
export const monthDay = (day: string): string => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

/** "11월 15일(일)" of "2026-11-15" (the weekday right after the day, no space), or "11월 15일" with `withWeekday` false. */
export const dateLabel = (day: string, withWeekday = true): string => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일${withWeekday ? `(${weekdayLetter(day)})` : ""}`;

/** Days in the month "2026-11". */
export const monthLength = (month: string): number => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Blank cells before the 1st of "2026-11" in a calendar whose weeks start on Sunday. */
export const monthLead = (month: string): number => weekdayOf(`${month}-01`);

/** "2026-01" … "2026-12": the months of a year, in order (a calendar's year view). */
export const monthsOf = (year: number): string[] => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);

/**
 * The cells of a month's calendar, weeks starting on Sunday (every calendar of the site does): null before the 1st
 * and after the last day, so each row is a whole week.
 */
export function monthCells(month: string): (string | null)[] {
  const cells: (string | null)[] = Array<null>(monthLead(month)).fill(null);
  for (let d = 1; d <= monthLength(month); d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** A month ("2026-11") kept inside first … last. */
export const clampMonth = (month: string, first: string, last: string): string => (month < first ? first : month > last ? last : month);

/**
 * Stepping a calendar shown by month or by year inside first … last (months): whether ‹ and › go anywhere, and how
 * many months one step is. The new month is `clampMonth(addMonths(ym, n * step), first, last)`: a year step from a
 * month near either end stops at that end. Pure, so each calendar keeps its month in whatever state it likes.
 */
export function monthSteps(ym: string, mode: "month" | "year", first: string, last: string): { canBack: boolean; canNext: boolean; step: number } {
  const year = Number(ym.slice(0, 4));
  return {
    canBack: mode === "month" ? ym > first : year > Number(first.slice(0, 4)),
    canNext: mode === "month" ? ym < last : year < Number(last.slice(0, 4)),
    step: mode === "month" ? 1 : 12,
  };
}

/**
 * The calendar's best days: the `count` highest of `list` by `value`, best first, leaving out those at 0 or below.
 * `tie` orders equal values; without it they keep the list's order.
 */
export function topDays<T>(list: Iterable<T>, value: (t: T) => number, count = 3, tie?: (a: T, b: T) => number): T[] {
  return [...list]
    .filter((t) => value(t) > 0)
    .sort((a, b) => value(b) - value(a) || (tie ? tie(a, b) : 0))
    .slice(0, count);
}
