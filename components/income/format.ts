// How 내 수익 writes money: every number on the page is shown in 원 or in 메소, as the visitor chose.
import { formatNumber, koreanUnits } from "@/lib/format";
import { EOK, weekdayOf, type Money } from "@/lib/income/calc";

export type Unit = "won" | "meso";

/** "9,261원" · "3억 1,937만 메소": a number that stands alone. */
export const money = (m: Money, unit: Unit): string => (unit === "won" ? `${formatNumber(m.won)}원` : `${koreanUnits(m.meso)} 메소`);

/** Meso in a narrow place: "3.19억" from 1억 up, "5,500만" under it. */
export const mesoShort = (meso: number): string => (meso >= EOK ? `${Math.round(meso / (EOK / 100)) / 100}억` : meso >= 10_000 ? `${formatNumber(meso / 10_000)}만` : formatNumber(meso));

/** A number inside a sentence that names what it is: no unit in 원 (the page's switch says it), the short form in 메소. */
export const short = (m: Money, unit: Unit): string => (unit === "won" ? formatNumber(m.won) : mesoShort(m.meso));

const eokOf = (meso: number, digits: number): string => `${(Math.round(meso / (EOK / 10 ** digits)) / 10 ** digits).toLocaleString("ko-KR")}억`;
/**
 * A calendar cell's number: always 억 ("324.12억", "0.55억"), whichever unit the page is in. A cell has no room to
 * say its unit, and 억 is how the game's money is read. Under 100만 there is no 억 to write: "50만".
 */
export const eok = (meso: number): string => (meso >= 1_000_000 ? eokOf(meso, 2) : mesoShort(meso));
/** Beside a picture in a calendar cell: one decimal from 100억, none from 1,000억 ("278.6억"), so it stays inside. */
export const eokLine = (meso: number): string => (meso >= 1_000_000 ? eokOf(meso, meso >= 1000 * EOK ? 0 : meso >= 100 * EOK ? 1 : 2) : mesoShort(meso));
/** The same in a phone's cell (about 28px of room, four characters): "324억" from 10억 up, "3.2억" under it. */
export const eokTiny = (meso: number): string => (meso >= 1_000_000 ? eokOf(meso, meso >= 10 * EOK ? 0 : 1) : mesoShort(meso));

/** The day of the month, and the weekday's letter, of "2026-11-25". */
export const dateOf = (day: string): number => Number(day.slice(8));
export const weekdayLetter = (day: string): string => "일월화수목금토"[weekdayOf(day)];

/** "11월 25일 (수)" of "2026-11-25". */
export const dayLabel = (day: string, withWeekday = true): string => `${Number(day.slice(5, 7))}월 ${dateOf(day)}일${withWeekday ? ` (${weekdayLetter(day)})` : ""}`;
