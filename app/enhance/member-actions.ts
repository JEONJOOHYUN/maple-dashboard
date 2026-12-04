"use server";

import { getMember } from "@/lib/auth/server";
import { askWithAccount, memberAccounts } from "@/lib/enhance/member";
import { accountRow, cleanAsks, type Sent } from "@/lib/enhance/member-api";
import { allowAttempt } from "@/lib/rate-limit";

// 강화 기록 is a public, static page: a visitor without a session never calls these, and a call without one is
// answered "guest" (the page goes on with the keys kept in the browser).

/** The member's connected NEXON accounts, to pick from in 강화 기록. */
export async function enhanceAccounts(): Promise<{ id: string; name: string; ok: boolean }[] | "guest" | "failed"> {
  const member = await getMember();
  if (!member) return "guest";
  return (await memberAccounts(member.id)) ?? "failed";
}

/**
 * What 강화 기록 would have asked NEXON, asked with the key of one of the member's own accounts (member-api.ts).
 * Every call is counted: two years of records are about 3,000 requests, 40 a call.
 */
export async function askNexon(account: string, asks: unknown): Promise<Sent> {
  const member = await getMember();
  if (!member) return "guest";
  const row = accountRow(account);
  const clean = cleanAsks(asks);
  if (row === null || !clean) return "failed";
  if (!(await allowAttempt([{ name: "enhance:ask", value: member.id, max: 400, windowSeconds: 600 }]))) return "limited";
  return (await askWithAccount(member.id, row, clean)) ?? "failed";
}
