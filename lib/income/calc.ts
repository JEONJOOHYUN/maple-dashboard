// 내 수익 arithmetic, kept apart from the screen so it can be tested.
// A day's hunting starts from nothing (the meso and the shards are moved away first), so what the character holds
// when it ends is the day's take. A record keeps the prices of its day: changing the price settings later does not
// move a past day. Boss money comes dated from the boss records (lib/income/boss.ts), already worked out.
import { monthLength, monthsOf, topDays } from "../days.ts";
import { addDays, dayStart, weekId } from "../kst.ts";

/** Auction fee taken off the shards, percent (spec §4-5: price × 0.97). */
export const SHARD_FEE = 3;
export const EOK = 100_000_000;

/** Limits of what a record may hold (the same as the table's checks, migration 017). */
export const MAX_MESO = 1_000_000_000_000;
export const MAX_SHARDS = 100_000;
export const MAX_SHARD_PRICE = 1_000_000_000;
export const MAX_WON_PER_EOK = 100_000;
export const FIRST_DAY = "2020-01-01";

/** One day's hunting: what was held at the end, and that day's prices. */
export type HuntDay = { day: string; meso: number; shards: number; shardPrice: number; fee: number; wonPerEok: number };
/** Boss money of one day at one won rate (public.income_boss_days): crystals shared, and this character's part of the drops. */
export type BossSum = { day: string; wonPerEok: number; crystal: number; loot: number };

/** The shards sold on the auction house, after its fee (meso, rounded down). Exact whatever the size. */
export const shardMeso = (d: Pick<HuntDay, "shards" | "shardPrice" | "fee">): number =>
  Number((BigInt(d.shards) * BigInt(d.shardPrice) * BigInt(100 - d.fee)) / BigInt(100));
/** A day's hunting income in meso. */
export const huntMeso = (d: Pick<HuntDay, "meso" | "shards" | "shardPrice" | "fee">): number => d.meso + shardMeso(d);
/** Meso as won at `wonPerEok` won for 1억 (rounded down; no float error up to the limits above). */
export const wonOf = (meso: number, wonPerEok: number): number => Math.floor(meso / EOK) * wonPerEok + Math.floor(((meso % EOK) * wonPerEok) / EOK);

/** An amount both ways: every screen number switches between 원 and 메소 without converting again. */
export type Money = { meso: number; won: number };
const NONE: Money = Object.freeze({ meso: 0, won: 0 });
const plus = (a: Money, b: Money): Money => ({ meso: a.meso + b.meso, won: a.won + b.won });
const sum = (list: readonly Money[]): Money => list.reduce(plus, NONE);

/** What one day is made of, in the order the calendar shows it. 사냥 = shard + meso, 보스 = loot + boss. */
export type Parts = { shard: Money; meso: Money; loot: Money; boss: Money };
export const NO_PARTS: Parts = Object.freeze({ shard: NONE, meso: NONE, loot: NONE, boss: NONE });
const plusParts = (a: Parts, b: Parts): Parts => ({ shard: plus(a.shard, b.shard), meso: plus(a.meso, b.meso), loot: plus(a.loot, b.loot), boss: plus(a.boss, b.boss) });

/**
 * A hunting day's two parts. The day's won is that of its whole meso; the shard part is its own won and the meso
 * part the rest, so the two lines always add up to the day's number.
 */
export function huntParts(d: HuntDay): Pick<Parts, "shard" | "meso"> {
  const shard = shardMeso(d);
  const shardWon = wonOf(shard, d.wonPerEok);
  return { shard: { meso: shard, won: shardWon }, meso: { meso: d.meso, won: wonOf(d.meso + shard, d.wonPerEok) - shardWon } };
}
/** A boss day's two parts, added up the same way as a hunting day's. */
function bossParts(b: BossSum): Pick<Parts, "loot" | "boss"> {
  const lootWon = wonOf(b.loot, b.wonPerEok);
  return { loot: { meso: b.loot, won: lootWon }, boss: { meso: b.crystal, won: wonOf(b.crystal + b.loot, b.wonPerEok) - lootWon } };
}

export type View = "all" | "hunt" | "boss";
export const huntOf = (p: Parts): Money => plus(p.shard, p.meso);
/** One hunting record's income: the one reading of a day's money (the list, a record being written or fixed). */
export const dayHunt = (d: Pick<HuntDay, "meso" | "shards" | "shardPrice" | "fee" | "wonPerEok">): Money => {
  const total = huntMeso(d);
  return { meso: total, won: wonOf(total, d.wonPerEok) };
};
/** The prices a day's record is worked out with. */
export type DayPrices = Pick<HuntDay, "shardPrice" | "fee" | "wonPerEok">;
/**
 * A day that already has a record keeps the prices it was made with, unless it is today: today follows the prices
 * in force (recording today again after a price change follows it). A day with no record takes the prices in force.
 * The page's preview and the server's save both go through this, so what is shown is what is kept.
 */
export const keepsItsPrices = (day: string, today: string): boolean => day !== today;
export function pricesOfDay(day: string, today: string, kept: DayPrices | null | undefined, now: DayPrices): DayPrices {
  return kept && keepsItsPrices(day, today) ? { shardPrice: kept.shardPrice, fee: kept.fee, wonPerEok: kept.wonPerEok } : now;
}
/** The prices in force (the member's own, else the site's) as a record made now takes them, with the auction fee. */
export const pricesInForce = (p: Pick<HuntDay, "shardPrice" | "wonPerEok">): DayPrices => ({ shardPrice: p.shardPrice, fee: SHARD_FEE, wonPerEok: p.wonPerEok });
/**
 * A record of `day` holding `held`, as it will be kept: its prices (pricesOfDay) and what it comes to. The record
 * panel and the list's correction both preview with this and both save with keepsItsPrices, so the same numbers for
 * the same day come to the same amount in either place.
 */
export function recordAt(day: string, today: string, held: Pick<HuntDay, "meso" | "shards">, kept: DayPrices | null | undefined, now: DayPrices): { prices: DayPrices; money: Money } {
  const prices = pricesOfDay(day, today, kept, now);
  return { prices, money: dayHunt({ ...held, ...prices }) };
}
export const bossOf = (p: Parts): Money => plus(p.loot, p.boss);
/** A day's number in one view: 전체 adds hunting and bosses (user 2026-12-03), the others one side. */
export const totalOf = (p: Parts, view: View): Money => (view === "hunt" ? huntOf(p) : view === "boss" ? bossOf(p) : plus(huntOf(p), bossOf(p)));

/** Every day that has anything, by date. */
export function dayTable(hunt: readonly HuntDay[], boss: readonly BossSum[]): Map<string, Parts> {
  const out = new Map<string, Parts>();
  for (const d of hunt) out.set(d.day, { ...NO_PARTS, ...huntParts(d) });
  for (const b of boss) out.set(b.day, plusParts(out.get(b.day) ?? NO_PARTS, { ...NO_PARTS, ...bossParts(b) }));
  return out;
}

/** The parts of every day from `from` to `to` (both included) added up, and how many of them have a hunting record. */
export function rangeSum(table: ReadonlyMap<string, Parts>, hunt: readonly HuntDay[], from: string, to: string): { parts: Parts; huntDays: number } {
  let parts = NO_PARTS;
  for (const [day, p] of table) if (day >= from && day <= to) parts = plusParts(parts, p);
  let huntDays = 0;
  for (const d of hunt) if (d.day >= from && d.day <= to) huntDays++;
  return { parts, huntDays };
}

/** The game week (Thursday to Wednesday) a day is in: its Thursday. */
export const weekOf = (day: string): string => weekId(dayStart(day));
export const monthOf = (day: string): string => day.slice(0, 7);
export const yearOf = (day: string): number => Number(day.slice(0, 4));
/** The last day of a month ("2026-11" → "2026-11-30"). */
export function monthLast(month: string): string {
  return `${month}-${String(monthLength(month)).padStart(2, "0")}`;
}
/** The days that brought most in a view, best first. */
export function bestDays(table: ReadonlyMap<string, Parts>, view: View, from: string, to: string, unit: keyof Money, count = 3): { day: string; parts: Parts; total: Money }[] {
  const rows = [...table].filter(([day]) => day >= from && day <= to).map(([day, parts]) => ({ day, parts, total: totalOf(parts, view) }));
  // A tie goes to the later day.
  return topDays(rows, (r) => r.total[unit], count, (a, b) => (a.day < b.day ? 1 : -1));
}

/** Hunting records by game week, newest week and newest day first. */
export function huntWeeks(hunt: readonly HuntDay[]): { week: string; days: HuntDay[]; total: Money }[] {
  const byWeek = new Map<string, HuntDay[]>();
  for (const d of hunt) {
    const w = weekOf(d.day);
    const days = byWeek.get(w);
    if (days) days.push(d);
    else byWeek.set(w, [d]);
  }
  return [...byWeek]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([week, days]) => ({ week, days: days.sort((a, b) => (a.day < b.day ? 1 : -1)), total: sum(days.map(dayHunt)) }));
}

/** Hunting income added up day by day over the `span` days that end on `to`: one point a day, for the graph. */
export function cumulative(hunt: readonly HuntDay[], to: string, span: number, unit: keyof Money): { day: string; value: number }[] {
  const from = addDays(to, -(span - 1));
  const byDay = new Map<string, number>();
  for (const d of hunt) if (d.day >= from && d.day <= to) byDay.set(d.day, dayHunt(d)[unit]);
  const out: { day: string; value: number }[] = [];
  let total = 0;
  for (let i = 0; i < span; i++) {
    const day = addDays(from, i);
    total += byDay.get(day) ?? 0;
    out.push({ day, value: total });
  }
  return out;
}

/** The twelve months of a year, each with its parts added up (null = nothing that month). */
export function yearMonths(table: ReadonlyMap<string, Parts>, year: number): { month: string; parts: Parts | null }[] {
  // One pass over the days, whatever the number of months.
  const byMonth = new Map<string, Parts>();
  for (const [day, p] of table) {
    if (yearOf(day) !== year) continue;
    const month = monthOf(day);
    byMonth.set(month, plusParts(byMonth.get(month) ?? NO_PARTS, p));
  }
  return monthsOf(year).map((month) => ({ month, parts: byMonth.get(month) ?? null }));
}
