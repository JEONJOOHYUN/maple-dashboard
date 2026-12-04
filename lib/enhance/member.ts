// 강화 기록 for a signed-in member, on the server (user 2026-12-05: "로그인 된 사람은 그 사람 api키로" · "키만 아이디
// 내에서, 내용은 브라우저"). The key kept with the account is opened here for that member's own account and handed to
// their browser, which uses it as a pasted key: NEXON straight from the browser, the records kept in the browser.
import "server-only";
import { openKey } from "@/lib/auth/key-crypto";
import { accountTag, openAccounts, type Opened } from "@/lib/homework/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

/** The member's connected accounts as 강화 기록 lists them (`ok` = its key opens). null = not readable. */
export async function memberAccounts(memberId: string): Promise<{ id: string; name: string; ok: boolean }[] | null> {
  const opened = await openAccounts(memberId);
  return opened && opened.map((a: Opened) => ({ id: accountTag(a.id), name: a.name, ok: a.get !== null }));
}

/** The key of the member's own account `row` (the query names the member), or null. Never logged. */
export async function memberKey(memberId: string, row: number): Promise<string | null> {
  const found = await supabaseAdmin().from("nexon_accounts").select("key_cipher").eq("user_id", memberId).eq("id", row).maybeSingle();
  if (found.error || !found.data) return null;
  try {
    return openKey(found.data.key_cipher, process.env.MAPLE_KEY_SECRET, memberId);
  } catch {
    return null;
  }
}
