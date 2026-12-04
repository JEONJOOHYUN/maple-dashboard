// Weekdays as every screen of the site writes them: weeks start on Sunday (일 ~ 토), days are "YYYY-MM-DD" read as
// calendar dates (UTC, so the weekday never moves with the browser's time zone).

export const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** 0 = Sunday … 6 = Saturday of "2026-11-25". */
export const weekdayOf = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay();

/** "수" of "2026-11-25". */
export const weekdayLetter = (day: string): string => WEEKDAYS[weekdayOf(day)];

/** Days in the month "2026-11". */
export const monthLength = (month: string): number => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Blank cells before the 1st of "2026-11" in a calendar whose weeks start on Sunday. */
export const monthLead = (month: string): number => weekdayOf(`${month}-01`);
