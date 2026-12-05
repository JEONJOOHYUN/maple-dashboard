// How 내 수익 writes money: every number on the page is shown in 원 or in 메소, as the visitor chose.
import { formatNumber, koreanUnits } from "@/lib/format";
import { weekdayLetter } from "@/lib/days";
import type { Money } from "@/lib/income/calc";
import { mesoShort } from "@/lib/income/format";

// The 억 forms live in lib/ (the home page's server action uses them too); re-exported so the page imports one file.
export { eokCell, eokLine, eokTiny, mesoShort } from "@/lib/income/format";

export type Unit = "won" | "meso";

/** "9,261원" · "3억 1,937만 메소": a number that stands alone. */
export const money = (m: Money, unit: Unit): string => (unit === "won" ? `${formatNumber(m.won)}원` : `${koreanUnits(m.meso)} 메소`);

/** A number inside a sentence that names what it is: no unit in 원 (the page's switch says it), the short form in 메소. */
export const short = (m: Money, unit: Unit): string => (unit === "won" ? formatNumber(m.won) : mesoShort(m.meso));

/** The day of the month, and the weekday's letter, of "2026-11-25". */
export const dateOf = (day: string): number => Number(day.slice(8));
export { weekdayLetter };

/** "11월 25일 (수)" of "2026-11-25". */
export const dayLabel = (day: string, withWeekday = true): string => `${Number(day.slice(5, 7))}월 ${dateOf(day)}일${withWeekday ? ` (${weekdayLetter(day)})` : ""}`;
