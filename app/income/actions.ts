"use server";

import { getMember } from "@/lib/auth/server";
import { addDays, kstDate } from "@/lib/kst";
import type { HuntDay } from "@/lib/income/calc";
import { cleanDate, cleanDay, cleanPrices, cleanYear, lastDayAt } from "@/lib/income/records";
import { OPEN_DAYS, addToDay, readBossDays, readRange, removeDay, saveDay, savePrices, type PricesNow, type Range } from "@/lib/income/server";
import { syncMemberBoss } from "@/lib/income/sync";
import { memberLimit } from "@/lib/rate-limit";

// 내 수익 is a member page: every call checks the session again (a call without one is answered "guest", the
// page then sends the visitor to the login). What the browser sends is checked in lib/income/records.ts.

const allowed = memberLimit("income");

/** Keeps one day's record. `keepPrices` = a correction of a kept day (its prices stay); otherwise today's prices. */
export async function saveIncomeDay(raw: unknown, keepPrices: boolean): Promise<HuntDay | "guest" | "failed"> {
  const member = await getMember();
  if (!member) return "guest";
  const input = cleanDay(raw, lastDayAt(Date.now()));
  if (!input || !(await allowed("save", member.id, 120))) return "failed";
  return (await saveDay(member.id, input, keepPrices === true)) ?? "failed";
}

/** Adds a second hunt to the day's record ("over" = the sum is more than a record holds). */
export async function addIncomeDay(raw: unknown): Promise<HuntDay | "over" | "guest" | "failed"> {
  const member = await getMember();
  if (!member) return "guest";
  const input = cleanDay(raw, lastDayAt(Date.now()));
  if (!input || !(await allowed("save", member.id, 120))) return "failed";
  return (await addToDay(member.id, input)) ?? "failed";
}

export async function removeIncomeDay(day: unknown): Promise<"ok" | "guest" | "failed"> {
  const member = await getMember();
  if (!member) return "guest";
  const date = cleanDate(day, lastDayAt(Date.now()));
  if (!date || !(await allowed("save", member.id, 120))) return "failed";
  return (await removeDay(member.id, date)) ? "ok" : "failed";
}

/** The member's own prices for the records to come (null = the site's). */
export async function saveIncomePrices(raw: unknown): Promise<PricesNow | "guest" | "failed"> {
  const member = await getMember();
  if (!member) return "guest";
  const input = cleanPrices(raw);
  if (!input || !(await allowed("save", member.id, 120))) return "failed";
  return (await savePrices(member.id, input)) ?? "failed";
}

/** One earlier year's records and boss money (the page opens with the last year). */
export async function readIncomeYear(year: unknown): Promise<Range | "guest" | "failed"> {
  const member = await getMember();
  if (!member) return "guest";
  const y = cleanYear(year, Number(kstDate(Date.now()).slice(0, 4)));
  if (!y || !(await allowed("read", member.id, 60))) return "failed";
  return (await readRange(member.id, `${y}-01-01`, `${y}-12-31`)) ?? "failed";
}

/**
 * Brings the boss records up to now with the member's connected NEXON accounts (it can take a while: past days are
 * asked for), then gives the boss money of the days the page opened with when anything was written.
 * none = no account connected or no character followed on the boss revenue page. `late` = some of this week's
 * clears have no day yet. `boss` is absent when nothing was written.
 */
export async function syncIncomeBoss(): Promise<{ boss?: Range["boss"]; late: boolean } | "none" | "guest" | "failed"> {
  const member = await getMember();
  if (!member) return "guest";
  // One sync per member, shared with the home tile and boss revenue: its own allowance (lib/income/sync.ts).
  const result = await syncMemberBoss(member.id);
  if (result === "none") return result;
  if (result === "failed" || result === "limited") return "failed";
  const late = result.endsWith("-late");
  if (!result.startsWith("changed")) return { late };
  const today = kstDate(Date.now());
  const boss = await readBossDays(member.id, addDays(today, -OPEN_DAYS), today);
  return boss ? { boss, late } : "failed";
}
