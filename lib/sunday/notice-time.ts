import holidayData from "./data/holidays.json" with { type: "json" };
import { addDays, dayStart, kstWeekday } from "../kst.ts";

/** Public holidays from the official calendar (data/holidays.json): only weekdays before a Sunday matter here. */
export const HOLIDAYS: ReadonlySet<string> = new Set(holidayData.dates);

/**
 * When NEXON puts up the Sunday's notice: Friday 10:00 KST, or the working day before when that Friday is a public
 * holiday (Thursday, Wednesday when Thursday is one too). NEXON's upload times since 2023-08 (160 notices) moved this way
 * on 6 of the 8 Friday-holiday weeks; the other two came earlier still (a Wednesday, and a Monday before a long Chuseok),
 * so the pages say "예정".
 */
export function noticeTime(sunday: string, holidays: ReadonlySet<string> = HOLIDAYS): { date: string; at: number } {
  let date = addDays(sunday, -2);
  // Never past Monday: a whole week of holidays does not happen, and the Cron reads from Wednesday on anyway.
  while (holidays.has(date) && kstWeekday(dayStart(date)) > 1) date = addDays(date, -1);
  return { date, at: dayStart(date) + 10 * 3_600_000 };
}
