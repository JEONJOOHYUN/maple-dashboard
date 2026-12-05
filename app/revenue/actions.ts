"use server";

import { updateTag } from "next/cache";
import { after } from "next/server";
import { getMember } from "@/lib/auth/server";
import { cleanPick } from "@/lib/homework/pick";
import { homeworkTag } from "@/lib/homework/server";
import { repriceBoss, syncBoss } from "@/lib/income/boss";
import { allowAttempt } from "@/lib/rate-limit";
import { MAX_ASKED } from "@/lib/revenue/data";
import { memberFaces, memberRevenue, memberSchedulers, saveSettings, type MemberRevenue, type States } from "@/lib/revenue/server";
import { cleanPatch, isEmptyPatch } from "@/lib/revenue/settings";

// The boss revenue page is public and static: a visitor without a session never calls these, and a call without
// one is answered "guest" (nothing is redirected: the page goes on with the keys kept in the browser).
// The browser sends one call at a time, so each takes a whole batch (every character at once).

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Calls a member may make in 10 minutes. One opening of the page makes one openRevenue, and per account one
// readFaces and one or two readSchedulers (this week, and the last day of last week for monthly bosses) for every
// 300 characters; a retry asks again. 120 is room for about ten openings with several accounts each in 10 minutes;
// beyond that it is not a person reading the page. Refused calls answer "failed" (or no pictures), which the page
// already shows as a failed account it can ask again.
const WINDOW = 600;
const OPENS = 60;
const READS = 120;
const counted = (what: string, id: string, max: number) => allowAttempt([{ name: `revenue:${what}`, value: id, max, windowSeconds: WINDOW }]);

// The bosses the member sees cleared here are kept by day for 내 수익 (lib/income/boss.ts), after the answer has
// gone out: the schedulers were just read and are kept, so it costs a call only for the day of a new clear.
// The page asks its characters in batches, one action each, and every batch would start a whole sync of its own
// (each reading every followed character and writing the same rows). One sync per member runs at a time on this
// server instance. A batch that comes while it runs cannot just share it (that sync may have read before this
// batch's schedulers were kept): it asks for one more run after it, so N batches at once make at most two syncs.
const syncing = new Map<string, { again: boolean; run: Promise<void> }>();
function syncSoon(memberId: string): Promise<void> {
  const going = syncing.get(memberId);
  if (going) {
    going.again = true;
    return going.run;
  }
  const entry = { again: false, run: Promise.resolve() };
  entry.run = (async () => {
    do {
      entry.again = false;
      await syncBoss(memberId).catch(() => {});
    } while (entry.again);
  })().finally(() => syncing.delete(memberId));
  syncing.set(memberId, entry);
  return entry.run;
}
const keepClears = (memberId: string) => after(() => syncSoon(memberId));

/** What the page opens with for a member. failed = the accounts or settings could not be read. */
export async function openRevenue(): Promise<MemberRevenue | "guest" | "failed"> {
  const member = await getMember();
  if (!member) return "guest";
  if (!(await counted("open", member.id, OPENS))) return "failed";
  keepClears(member.id);
  return (await memberRevenue(member.id)) ?? "failed";
}

/** This week's schedulers of the member's characters, or with `date` those of the last day of last week. */
export async function readSchedulers(ocids: string[], date?: string): Promise<States | "guest" | "failed"> {
  const member = await getMember();
  if (!member) return "guest";
  if (date !== undefined && (typeof date !== "string" || !DATE.test(date))) return "failed";
  if (!(await counted("schedulers", member.id, READS))) return "failed";
  if (date === undefined) keepClears(member.id);
  return (await memberSchedulers(member.id, cleanPick(ocids, MAX_ASKED), date)) ?? "failed";
}

/** Look pictures of the member's characters, by id. */
export async function readFaces(ocids: string[]): Promise<Record<string, string>> {
  const member = await getMember();
  if (!member) return {};
  if (!(await counted("faces", member.id, READS))) return {};
  return (await memberFaces(member.id, cleanPick(ocids, MAX_ASKED))) ?? {};
}

/**
 * Drops what NEXON said for the member (kept a few minutes, shared with the homework page), so the calls after
 * this one ask again. Every such round spends the member's own call allowance, so it is counted.
 */
export async function refreshRevenue(): Promise<"ok" | "limited" | "guest"> {
  const member = await getMember();
  if (!member) return "guest";
  const allowed = await allowAttempt([{ name: "revenue:refresh", value: member.id, max: 10, windowSeconds: 600 }]);
  if (!allowed) return "limited";
  updateTag(homeworkTag(member.id));
  return "ok";
}

/** Merges what the member changed (lib/revenue/settings.ts `Patch`) into the settings kept with the account. */
export async function saveRevenueSettings(patch: unknown): Promise<"ok" | "guest" | "failed"> {
  const member = await getMember();
  if (!member) return "guest";
  const cleaned = cleanPatch(patch);
  if (!cleaned) return "failed";
  if (isEmptyPatch(cleaned)) return "ok";
  // The page sends changes together about once a second at most; far above that is not a person.
  const allowed = await allowAttempt([{ name: "revenue:save", value: member.id, max: 300, windowSeconds: 600 }]);
  if (!allowed) return "failed";
  if (!(await saveSettings(member.id, cleaned))) return "failed";
  // What a kept boss came to follows a party size, a checked drop, a price (picking characters does not change it).
  if (cleaned.party || cleaned.marks || cleaned.prices || cleaned.fee !== undefined || cleaned.material !== undefined) after(() => repriceBoss(member.id).catch(() => {}));
  return "ok";
}
