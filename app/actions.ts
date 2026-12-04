"use server";

import { clearHintCookie, getMember } from "@/lib/auth/server";
import { syncBoss } from "@/lib/income/boss";
import { eok } from "@/components/income/format";
import { memberWeek } from "@/lib/income/server";
import { allowAttempt } from "@/lib/rate-limit";

const TEN_MINUTES = 600;

/** Written out here (as the calendar of 내 수익 writes meso), so the home page loads no formatter for two numbers. */
export type MyWeek = { hunt: string; boss: string };

/**
 * The numbers of the home page's "이번 주 내 메이플" tile, asked for after the page is open: the page itself never
 * waits for a member's data. Asked twice: first what is kept, at once; then with `fresh`, after the boss records are
 * brought up to now as opening 내 수익 does (out of the same allowance; NEXON can take long, and the kept numbers
 * are on the tile meanwhile).
 * "guest" = the header's mark of a sign-in was stale: it is taken away here, so the page shows a visitor's tile.
 */
export async function myWeek(fresh = false): Promise<MyWeek | "guest" | "failed" | "same"> {
  const member = await getMember();
  if (!member) {
    await clearHintCookie();
    return "guest";
  }
  if (!(await allowAttempt([{ name: "home:week", value: member.id, max: 240, windowSeconds: TEN_MINUTES }]))) return "failed";
  if (fresh) {
    if (!(await allowAttempt([{ name: "income:sync", value: member.id, max: 20, windowSeconds: TEN_MINUTES }]))) return "failed";
    // Nothing new written: the first answer stands.
    if (!(await syncBoss(member.id).catch(() => "failed")).startsWith("changed")) return "same";
  }
  const week = await memberWeek(member.id);
  return week ? { hunt: eok(week.hunt.meso), boss: eok(week.boss.meso) } : "failed";
}
