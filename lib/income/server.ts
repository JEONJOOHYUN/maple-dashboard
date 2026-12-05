// 내 수익 for a signed-in member, on the server: the hunting records, the member's own prices, and the boss money
// by day (public.income_days · income_settings · income_boss, migration 017). The tables have no policy, so they
// are read and written with the service role key and every query names the member.
import "server-only";
import { addDays, kstDate } from "@/lib/kst";
import { siteValues } from "@/lib/site-values/server";
import { market, type SiteValues } from "@/lib/site-values/values";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { SHARD_FEE, bossOf, dayTable, huntOf, pricesOfDay, rangeSum, weekOf, type BossSum, type DayPrices, type HuntDay, type Money } from "./calc";
import { overHeld, type DayInput, type PriceInput } from "./records";

/** What the page opens with reaches this far back: the year's graph, and the game week that began last year. */
export const OPEN_DAYS = 370;
/** The longest stretch one read answers for (a year and its edges). */
const MAX_RANGE_DAYS = 400;
/** Far above a year of days (PostgREST answers 1,000 rows a call). */
const MAX_ROWS = 1000;

type IncomeSettings = PriceInput & {
  /** The last boss week whose clears are all kept (its Thursday); "" = none yet. */
  bossClosed: string;
  /** The last month whose monthly boss clears are all kept ("YYYY-MM"); "" = none yet. */
  bossMonth: string;
};
/** The prices a record made now gets: the member's own, else the site's. */
export type PricesNow = { shardPrice: number; wonPerEok: number; own: PriceInput; site: { shardPrice: number; wonPerEok: number } };

/** The member's settings: all empty when none are kept yet, undefined = they could not be read. */
export async function readIncomeSettings(memberId: string): Promise<IncomeSettings | undefined> {
  const found = await supabaseAdmin().from("income_settings").select("shard_price, won_per_eok, boss_closed, boss_month").eq("user_id", memberId).maybeSingle();
  if (found.error) return undefined;
  const row = found.data;
  return { shardPrice: row?.shard_price == null ? null : Number(row.shard_price), wonPerEok: row?.won_per_eok == null ? null : Number(row.won_per_eok), bossClosed: row?.boss_closed ?? "", bossMonth: row?.boss_month ?? "" };
}

/** `values` = the site values (siteValues), read by the caller together with whatever else it reads. */
export function pricesNow(own: PriceInput, values: SiteValues): PricesNow {
  const m = market(values);
  const site = { shardPrice: m.shard, wonPerEok: m.mesoWon };
  return { shardPrice: own.shardPrice ?? site.shardPrice, wonPerEok: own.wonPerEok ?? site.wonPerEok, own: { shardPrice: own.shardPrice, wonPerEok: own.wonPerEok }, site };
}

const DAY_COLUMNS = "day, meso, shards, shard_price, fee, won_per_eok";
type DayRow = { day: string; meso: number | string; shards: number; shard_price: number | string; fee: number; won_per_eok: number };
const dayOf = (r: DayRow): HuntDay => ({ day: r.day, meso: Number(r.meso), shards: r.shards, shardPrice: Number(r.shard_price), fee: r.fee, wonPerEok: r.won_per_eok });

export type Range = { from: string; to: string; days: HuntDay[]; boss: BossSum[] };

/** The hunting records and the boss money by day from `from` to `to` (both included). null = not readable, or too long a stretch. */
export async function readRange(memberId: string, from: string, to: string): Promise<Range | null> {
  if (from > to || addDays(from, MAX_RANGE_DAYS) < to) return null;
  const [days, boss] = await Promise.all([
    supabaseAdmin().from("income_days").select(DAY_COLUMNS).eq("user_id", memberId).gte("day", from).lte("day", to).order("day").limit(MAX_ROWS),
    readBossDays(memberId, from, to),
  ]);
  if (days.error || !boss) return null;
  return { from, to, days: (days.data as DayRow[]).map(dayOf), boss };
}

/**
 * The member's game week so far (its Thursday to today): the hunting take and the boss money, added up the way the
 * 내 수익 page adds its own "이번 주" (the home page shows the same two numbers). null = not readable.
 */
export async function memberWeek(memberId: string, now = Date.now()): Promise<{ hunt: Money; boss: Money } | null> {
  const today = kstDate(now);
  const range = await readRange(memberId, weekOf(today), today);
  if (!range) return null;
  const { parts } = rangeSum(dayTable(range.days, range.boss), range.days, range.from, range.to);
  return { hunt: huntOf(parts), boss: bossOf(parts) };
}

/** The boss money by day from `from` to `to` (both included). null = not readable. */
export async function readBossDays(memberId: string, from: string, to: string): Promise<BossSum[] | null> {
  const found = await supabaseAdmin().rpc("income_boss_days", { p_user: memberId, p_from: from, p_to: to }).limit(MAX_ROWS);
  if (found.error) return null;
  return (found.data as { day: string; won_per_eok: number; crystal: number | string; loot: number | string }[]).map((b) => ({ day: b.day, wonPerEok: b.won_per_eok, crystal: Number(b.crystal), loot: Number(b.loot) }));
}

export type IncomeOpen = Range & {
  /** Today (KST) as the server has it: a record cannot be of a later day. */
  today: string;
  prices: PricesNow;
  /** A NEXON account is connected: the boss money can be read for the member. */
  connected: boolean;
  /** The earliest day that has anything kept (the calendar goes back that far); null = nothing yet. */
  first: string | null;
  /** The earliest hunting record (the list of records goes back that far); null = none yet. */
  firstHunt: string | null;
};

/** The earliest day of one table for the member (null = none, or not readable: the calendar then stops at what is loaded). */
async function firstDay(memberId: string, table: "income_days" | "income_boss"): Promise<string | null> {
  const found = await supabaseAdmin().from(table).select("day").eq("user_id", memberId).order("day").limit(1);
  return found.error ? null : ((found.data[0]?.day as string | undefined) ?? null);
}

/** What the page opens with: the last year of records and the prices in force. null = they could not be read. */
export async function memberIncome(memberId: string, now = Date.now()): Promise<IncomeOpen | null> {
  const today = kstDate(now);
  const [settings, range, accounts, hunt, boss, values] = await Promise.all([
    readIncomeSettings(memberId),
    readRange(memberId, addDays(today, -OPEN_DAYS), today),
    supabaseAdmin().from("nexon_accounts").select("id", { count: "exact", head: true }).eq("user_id", memberId),
    firstDay(memberId, "income_days"),
    firstDay(memberId, "income_boss"),
    siteValues(),
  ]);
  if (!settings || !range) return null;
  const first = hunt && boss ? (hunt < boss ? hunt : boss) : (hunt ?? boss);
  return { ...range, today, prices: pricesNow(settings, values), connected: !accounts.error && (accounts.count ?? 0) > 0, first, firstHunt: hunt };
}

/** The prices a record made now is kept with (the member's own, else the site's). null = they could not be read. */
async function pricesToKeep(memberId: string): Promise<DayPrices | null> {
  const [settings, values] = await Promise.all([readIncomeSettings(memberId), siteValues()]);
  if (!settings) return null;
  const prices = pricesNow(settings, values);
  return { shardPrice: prices.shardPrice, fee: SHARD_FEE, wonPerEok: prices.wonPerEok };
}
/** The table's columns of a record's prices. */
const priceColumns = (p: DayPrices) => ({ shard_price: p.shardPrice, fee: p.fee, won_per_eok: p.wonPerEok });

/**
 * Keeps one day's record. A day recorded from the top of the page takes the prices in force now (recording today
 * again after a price change follows it); a day corrected in its row (`keepPrices`) keeps the prices it was made
 * with, and only falls back to today's when the row is gone. null = it could not be kept.
 */
export async function saveDay(memberId: string, input: DayInput, keepPrices: boolean): Promise<HuntDay | null> {
  const db = supabaseAdmin();
  const now = new Date().toISOString();
  if (keepPrices) {
    const changed = await db.from("income_days").update({ meso: input.meso, shards: input.shards, updated_at: now }).eq("user_id", memberId).eq("day", input.day).select(DAY_COLUMNS);
    if (changed.error) return null;
    if (changed.data.length) return dayOf(changed.data[0] as DayRow);
  }
  const prices = await pricesToKeep(memberId);
  if (!prices) return null;
  const made = await db
    .from("income_days")
    .upsert({ user_id: memberId, day: input.day, meso: input.meso, shards: input.shards, ...priceColumns(prices), updated_at: now }, { onConflict: "user_id,day" })
    .select(DAY_COLUMNS)
    .single();
  return made.error ? null : dayOf(made.data as DayRow);
}

/**
 * A second hunt of the day: what it brought is added to what the day keeps now, read here rather than taken from the
 * page (another device may have added since the page was opened). A past day that has a record keeps its own prices;
 * today and a new day take those in force now (calc.ts pricesOfDay, which the page's preview uses too). "over" = the
 * sum is more than a record holds. null = it could not be kept.
 *
 * Two adds at once must not both start from the same sum (one hunt would be lost): the sum is written only while the
 * row still holds what was read (or, for a new day, only if no row has appeared), and read again otherwise.
 */
export async function addToDay(memberId: string, input: DayInput): Promise<HuntDay | "over" | null> {
  const db = supabaseAdmin();
  const now = await pricesToKeep(memberId);
  if (!now) return null;
  const today = kstDate(Date.now());
  // Each lost race means another add went in, so n adds at once need at most n tries.
  for (let tries = 0; tries < 8; tries++) {
    const kept = await db.from("income_days").select(DAY_COLUMNS).eq("user_id", memberId).eq("day", input.day).maybeSingle();
    if (kept.error) return null;
    const had = kept.data ? dayOf(kept.data as DayRow) : null;
    const meso = (had?.meso ?? 0) + input.meso;
    const shards = (had?.shards ?? 0) + input.shards;
    const over = overHeld(meso, shards);
    if (over.overMeso || over.overShards) return "over";
    const row = { meso, shards, ...priceColumns(pricesOfDay(input.day, today, had, now)), updated_at: new Date().toISOString() };
    if (!kept.data) {
      const made = await db.from("income_days").insert({ user_id: memberId, day: input.day, ...row }).select(DAY_COLUMNS).single();
      if (!made.error) return dayOf(made.data as DayRow);
      if (made.error.code !== "23505") return null; // 23505 = another add made the row first: read it again
      continue;
    }
    const changed = await db
      .from("income_days")
      .update(row)
      .eq("user_id", memberId)
      .eq("day", input.day)
      .eq("meso", kept.data.meso)
      .eq("shards", kept.data.shards)
      // The prices too: a past day's sum is written with the prices that were read, so they must still be the row's.
      .eq("shard_price", kept.data.shard_price)
      .eq("fee", kept.data.fee)
      .eq("won_per_eok", kept.data.won_per_eok)
      .select(DAY_COLUMNS);
    if (changed.error) return null;
    if (changed.data.length) return dayOf(changed.data[0] as DayRow);
  }
  return null;
}

/** Takes one day's record out (true also when there was none). */
export async function removeDay(memberId: string, day: string): Promise<boolean> {
  const gone = await supabaseAdmin().from("income_days").delete().eq("user_id", memberId).eq("day", day);
  return !gone.error;
}

/** Keeps the member's own prices for the records to come (null = the site's again). Past records do not move. */
export async function savePrices(memberId: string, input: PriceInput): Promise<PricesNow | null> {
  const [kept, values] = await Promise.all([
    supabaseAdmin()
      .from("income_settings")
      .upsert({ user_id: memberId, shard_price: input.shardPrice, won_per_eok: input.wonPerEok, updated_at: new Date().toISOString() }, { onConflict: "user_id" }),
    siteValues(),
  ]);
  return kept.error ? null : pricesNow(input, values);
}
