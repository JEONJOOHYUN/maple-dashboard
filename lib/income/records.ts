// What the 내 수익 page sends, checked before it is kept (the browser's own checks are for the person, these for
// the table). Pure: the same checks run in tests.
import { kstDate } from "../kst.ts";
import { parseNum } from "../number-text.ts";
import { EOK, FIRST_DAY, MAX_MESO, MAX_SHARD_PRICE, MAX_SHARDS, MAX_WON_PER_EOK } from "./calc.ts";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const whole = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;

/**
 * The last day a record may be of, as the server counts it at `now`: today (KST), and in the last minutes before
 * midnight tomorrow too. A browser clock a little ahead of the server's has moved the page on to the new day already
 * (components/income/use-today.ts); a day further on is still refused.
 */
export const CLOCK_SLACK_MS = 10 * 60_000;
export const lastDayAt = (now: number): string => kstDate(now + CLOCK_SLACK_MS);

/** A calendar day that exists, from the first one kept up to `today` (the server passes lastDayAt): no record of a day to come. */
export function cleanDate(raw: unknown, today: string): string | null {
  if (typeof raw !== "string" || !DAY.test(raw) || raw < FIRST_DAY || raw > today) return null;
  const t = Date.parse(`${raw}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === raw ? raw : null;
}

/** What was held when the day's hunting ended. */
export type DayInput = { day: string; meso: number; shards: number };
export function cleanDay(raw: unknown, today: string): DayInput | null {
  if (!raw || typeof raw !== "object") return null;
  const { day, meso, shards } = raw as Record<string, unknown>;
  const date = cleanDate(day, today);
  return date && whole(meso, MAX_MESO) && whole(shards, MAX_SHARDS) ? { day: date, meso, shards } : null;
}

/** The member's own prices for the records to come: null = follow the site's. */
export type PriceInput = { shardPrice: number | null; wonPerEok: number | null };
export function cleanPrices(raw: unknown): PriceInput | null {
  if (!raw || typeof raw !== "object") return null;
  const { shardPrice, wonPerEok } = raw as Record<string, unknown>;
  if (shardPrice !== null && !whole(shardPrice, MAX_SHARD_PRICE)) return null;
  if (wonPerEok !== null && !whole(wonPerEok, MAX_WON_PER_EOK)) return null;
  return { shardPrice, wonPerEok };
}

/** A year the page may ask for. */
export const cleanYear = (raw: unknown, thisYear: number): number | null => (typeof raw === "number" && Number.isInteger(raw) && raw >= Number(FIRST_DAY.slice(0, 4)) && raw <= thisYear ? raw : null);

/**
 * The meso field takes both ways of writing: 억 ("2.867"), or the whole number as the game shows it and as it is
 * copied from there ("286,700,000"). A record holds 1조 at most = 10,000억, so a number above 10,000 without a
 * decimal point can only be the whole number.
 */
const MOST_EOK = MAX_MESO / EOK;
export const mesoIsWhole = (text: string): boolean => !text.includes(".") && parseNum(text) > MOST_EOK;
export const mesoOfText = (text: string): number => Math.round(mesoIsWhole(text) ? parseNum(text) : parseNum(text) * EOK);
/** A kept meso as the field's text: 억 when that is short (a multiple of 1만), else the whole number. */
export const textOfMeso = (meso: number): string => {
  if (meso > MOST_EOK && meso % 10_000 !== 0) return String(meso);
  const text = (meso / EOK).toFixed(8);
  return text.includes(".") ? text.replace(/\.?0+$/, "") : text;
};

/** Which of the two is more than a record holds (a day's sum too, when a hunt is added: page and server alike). */
export const overHeld = (meso: number, shards: number) => ({ overMeso: meso > MAX_MESO, overShards: shards > MAX_SHARDS });

/** What the two fields say, and whether it is more than a record holds. */
export function heldOf(mesoText: string, shardText: string): { meso: number; shards: number; over: boolean; overMeso: boolean; overShards: boolean } {
  const meso = mesoOfText(mesoText);
  const shards = Math.round(parseNum(shardText));
  const { overMeso, overShards } = overHeld(meso, shards);
  return { meso, shards, over: overMeso || overShards, overMeso, overShards };
}
