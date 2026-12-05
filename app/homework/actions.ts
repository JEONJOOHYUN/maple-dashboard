"use server";

import { cookies } from "next/headers";
import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { getMember } from "@/lib/auth/server";
import { PICK_COOKIE, cleanPick, isOcid } from "@/lib/homework/pick";
import { homeworkTag, memberCharacters, memberTaskList, saveMemberTasks, savePick, settlePick, type PickData, type TaskEditor } from "@/lib/homework/server";
import { allowAttempt } from "@/lib/rate-limit";
import { MAX_PICKED } from "@/lib/revenue/data";
import { readSettings } from "@/lib/revenue/server";

export type RefreshState = { error?: string };

// The picker is opened (every character read) and saved by hand, a few times a visit: 60 of each in 10 minutes is
// far above a person and stops a script from making the server read and write the lists over and over.
const PICKS_PER_10_MIN = 60;
const counted = (what: string, id: string) => allowAttempt([{ name: `homework:${what}`, value: id, max: PICKS_PER_10_MIN, windowSeconds: 600 }]);

async function member() {
  const found = await getMember();
  if (!found) redirect("/login?next=/homework");
  return found;
}

/** The pick cookie of before (lib/homework/pick.ts) lived on this page only; a browser that still has one loses it here. */
async function dropPickCookie() {
  const store = await cookies();
  if (store.has(PICK_COOKIE)) store.delete({ name: PICK_COOKIE, path: "/homework" });
}

/**
 * Asks NEXON again instead of showing the answer kept for five minutes. Every refresh spends the member's own call
 * allowance (a call per character), so it is counted per member.
 */
export async function refreshHomework(): Promise<RefreshState> {
  const { id } = await member();
  const allowed = await allowAttempt([{ name: "homework:refresh", value: id, max: 10, windowSeconds: 600 }]);
  if (!allowed) return { error: "새로 고침이 너무 잦음 → 잠시 뒤 다시" };
  updateTag(homeworkTag(id));
  refresh();
  return {};
}

/** Every character of the member's accounts, for the picker. null = they could not be read (or over the limit). */
export async function loadCharacters(): Promise<PickData | null> {
  const { id } = await member();
  if (!(await counted("load", id))) return null;
  const [found, revenue] = await Promise.all([memberCharacters(id), readSettings(id)]);
  return found && { ...found, revenue: revenue?.picked ?? null };
}

/**
 * Keeps the characters the member picked, with the account. Nothing picked = back to the automatic choice. The ids
 * are only checked for their shape here: the page shows a picked character only when it is on one of the member's
 * own lists. false = it could not be kept.
 */
export async function saveCharacters(ocids: string[]): Promise<boolean> {
  const { id } = await member();
  if (!(await counted("save", id))) return false;
  if (!(await savePick(id, cleanPick(ocids, MAX_PICKED)))) return false;
  await dropPickCookie();
  refresh();
  return true;
}

/**
 * The first visit settles the member's pick with the account (lib/homework/server.ts settlePick): asked by the
 * page once it is open, since a page cannot write while it renders. From then on the home page can count the same
 * characters, and a pick cookie of before is gone.
 */
export async function settleFirstPick(): Promise<void> {
  const { id } = await member();
  if (await settlePick(id)) await dropPickCookie();
}

/** The "숙제 고르기" editor of one of the member's characters. null = not theirs, not readable now, or over the limit. */
export async function loadTasks(ocid: string): Promise<TaskEditor | null> {
  const { id } = await member();
  if (!isOcid(ocid) || !(await counted("tasks", id))) return null;
  return memberTaskList(id, ocid);
}

/** Keeps the homework picked for one character (lib/homework/server.ts saveMemberTasks), then draws the page again. */
export async function saveTasks(ocid: string, picks: Record<string, boolean | string>): Promise<boolean> {
  const { id } = await member();
  if (!isOcid(ocid) || !(await counted("tasks-save", id))) return false;
  if (!(await saveMemberTasks(id, ocid, picks))) return false;
  refresh();
  return true;
}
