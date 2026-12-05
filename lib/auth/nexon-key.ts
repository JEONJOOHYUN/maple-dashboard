// A member's own NEXON API key, on the server: asking NEXON whose key it is, and sealing it for the database.
// The key is never logged, never sent back to the browser and never cached.
import "server-only";
import { characterWorldsOf, mainCharacter } from "@/lib/enhance/client";
import { BASE, CALL_TIMEOUT_MS, KEY_HEADER, kindOf, type RawCharacterList } from "@/lib/nexon/open-api";
import { openKey, sealKey } from "./key-crypto";

/** badKey = wrong or revoked key · quota = the key's call limit · busy = NEXON under maintenance. */
export type KeyProblem = "badKey" | "quota" | "busy" | "failed";
export type KeyCheck = { ok: true; ouid: string; name: string; world: string } | { ok: false; problem: KeyProblem };

/**
 * One call to NEXON with a member's key (never cached by the fetch layer: the key is in its header).
 * `code` = NEXON's own error code when it gave one (OPENAPI00009 …).
 */
export async function ask<T>(path: string, key: string, params?: Record<string, string>): Promise<{ body: T } | { problem: KeyProblem; code?: string }> {
  let res: Response;
  try {
    const query = params ? `?${new URLSearchParams(params)}` : "";
    res = await fetch(`${BASE}/${path}${query}`, { headers: { [KEY_HEADER]: key }, cache: "no-store", signal: AbortSignal.timeout(CALL_TIMEOUT_MS) });
  } catch {
    return { problem: "failed" };
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: { name?: string } }) | null;
  if (res.ok && body) return { body };
  // A value NEXON does not take ("param") is not the member's to fix: it is a failure here.
  const code = body?.error?.name ?? "";
  return { problem: kindOf(res.status, code, false), code };
}

/**
 * Whose key this is: NEXON's account id (the same for every key of one account) and the account's main character,
 * which names the account in the list. Two calls; the second may fail without failing the check.
 */
export async function checkNexonKey(key: string): Promise<KeyCheck> {
  const who = await ask<{ ouid?: string }>("ouid", key);
  if ("problem" in who) return { ok: false, problem: who.problem };
  const ouid = who.body.ouid;
  if (typeof ouid !== "string" || !ouid) return { ok: false, problem: "failed" };

  const list = await ask<RawCharacterList>("character/list", key);
  if ("problem" in list) return { ok: true, ouid, name: "", world: "" };
  const name = mainCharacter(list.body);
  return { ok: true, ouid, name, world: characterWorldsOf(list.body)[name] ?? "" };
}

// The secret is read here only, so no other file handles MAPLE_KEY_SECRET.
export const sealMemberKey = (key: string, memberId: string) => sealKey(key, process.env.MAPLE_KEY_SECRET, memberId);
/** A key sealed by sealMemberKey for this member. Throws when it does not open (another secret, another member, changed). */
export const openMemberKey = (sealed: string, memberId: string) => openKey(sealed, process.env.MAPLE_KEY_SECRET, memberId);
