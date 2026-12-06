"use server";

import { clearHintCookie, getMember } from "@/lib/auth/server";
import { homeworkLeft, type HomeworkLeft } from "@/lib/homework/model";
import { memberBoard } from "@/lib/homework/server";
import { eokCell } from "@/lib/income/format";
import { memberWeek } from "@/lib/income/server";
import { syncMemberBoss } from "@/lib/income/sync";
import { memberLimit } from "@/lib/rate-limit";

/** Written out here (as the calendar of 내 수익 writes meso), so the home page loads no formatter for two numbers. */
export type MyWeek = { hunt: string; boss: string };
/** `week` null = the kept numbers stand · `homework` null = no number to say (lib/homework/model.ts homeworkLeft). */
export type MyWeekNow = { week: MyWeek | null; homework: HomeworkLeft | null };

const count = memberLimit("home");
const allowed = (memberId: string) => count("week", memberId, 240);

async function weekOf(memberId: string): Promise<MyWeek | null> {
  const week = await memberWeek(memberId);
  return week && { hunt: eokCell(week.hunt.meso), boss: eokCell(week.boss.meso) };
}

/**
 * The numbers of the home page's "이번 주 내 메이플" tile, asked for after the page is open: the page itself never
 * waits for a member's data. Two questions: this one answers at once with what is kept; myWeekNow asks NEXON, and
 * the kept numbers are on the tile meanwhile.
 * "guest" = the header's mark of a sign-in was stale: it is taken away here, so the page shows a visitor's tile.
 */
export async function myWeek(): Promise<MyWeek | "guest" | "failed"> {
  const member = await getMember();
  if (!member) {
    await clearHintCookie();
    return "guest";
  }
  return ((await allowed(member.id)) && (await weekOf(member.id))) || "failed";
}

/**
 * The tile as of now. The boss records are brought up to now by the member's one sync, shared with 내 수익 and boss
 * revenue (lib/income/sync.ts: a sync running or just ended answers without spending the allowance),
 * and the homework is read as the homework page reads it: the same characters, the same answers kept for five
 * minutes. Both ask NEXON with the member's key, at the same time.
 */
export async function myWeekNow(): Promise<MyWeekNow | "failed"> {
  const member = await getMember();
  if (!member || !(await allowed(member.id))) return "failed";
  const [week, homework] = await Promise.all([weekNow(member.id), homeworkNow(member.id)]);
  return { week, homework };
}

/** null = nothing new was written (or the allowance is spent, or NEXON did not answer): the kept numbers stand. */
async function weekNow(memberId: string): Promise<MyWeek | null> {
  if (!(await syncMemberBoss(memberId)).startsWith("changed")) return null;
  return weekOf(memberId);
}

async function homeworkNow(memberId: string): Promise<HomeworkLeft | null> {
  const board = await memberBoard(memberId).catch(() => null);
  return board && homeworkLeft(board);
}
