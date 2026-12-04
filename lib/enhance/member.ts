// 강화 기록 for a signed-in member, on the server (user 2026-12-05: "로그인 된 사람은 그 사람 api키로"). The member's
// key is opened here, for that member's own connected account only, and never leaves: the browser sends what it
// would have asked NEXON (member-api.ts) and gets NEXON's answers back. Only the requests 강화 기록 makes pass.
import "server-only";
import { openAccounts, type Opened } from "@/lib/homework/server";
import type { Answer, Ask } from "./member-api";

/** The member's connected accounts as 강화 기록 lists them (`ok` = its key opens). null = not readable. */
export async function memberAccounts(memberId: string): Promise<{ id: string; name: string; ok: boolean }[] | null> {
  const opened = await openAccounts(memberId);
  return opened && opened.map((a: Opened) => ({ id: `m${a.id}`, name: a.name, ok: a.get !== null }));
}

/** NEXON's answers to the requests, asked with the key of the member's account `row`. null = no such account of theirs. */
export async function askWithAccount(memberId: string, row: number, asks: Ask[]): Promise<Answer[] | null> {
  const opened = await openAccounts(memberId);
  const account = opened?.find((a) => a.id === row);
  if (!account?.get) return null;
  const get = account.get;
  return Promise.all(asks.map(async ({ path, params }): Promise<Answer> => get(path, params)));
}
