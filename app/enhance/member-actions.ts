"use server";

import { getMember } from "@/lib/auth/server";
import { memberAccounts, memberKey } from "@/lib/enhance/member";
import { tagRow } from "@/lib/homework/server";
import { allowAttempt } from "@/lib/rate-limit";

// 강화 기록 is a public, static page: a visitor without a session never calls these, and a call without one is
// answered "guest" (the page goes on with the keys kept in the browser).

/** The member's connected NEXON accounts, to pick from in 강화 기록. */
export async function enhanceAccounts(): Promise<{ id: string; name: string; ok: boolean }[] | "guest" | "failed"> {
  const member = await getMember();
  if (!member) return "guest";
  // Asked once per opening of the page: 60 in 10 minutes is far above a person. Refused = "failed", which the
  // page already takes as "no accounts to offer" (a pasted key still works).
  if (!(await allowAttempt([{ name: "enhance:accounts", value: member.id, max: 60, windowSeconds: 600 }]))) return "failed";
  return (await memberAccounts(member.id)) ?? "failed";
}

/**
 * The key of one of the member's own accounts, for their browser to ask NEXON with (user 2026-12-05: "키만 아이디
 * 내에서"): the page holds it in memory only. Counted, as every opening of a key is.
 */
export async function enhanceKey(account: string): Promise<{ key: string } | "guest" | "limited" | "failed"> {
  const member = await getMember();
  if (!member) return "guest";
  const row = tagRow(account);
  if (row === null) return "failed";
  if (!(await allowAttempt([{ name: "enhance:key", value: member.id, max: 60, windowSeconds: 600 }]))) return "limited";
  const key = await memberKey(member.id, row);
  return key ? { key } : "failed";
}
