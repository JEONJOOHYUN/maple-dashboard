// Call limits counted in the database (public.rate_counters · counter_hit(), migration 007): every server
// instance must see the same count. Used by the Server Actions that make NEXON or the database work for a visitor
// or a member (app/*/actions.ts: API keys, the home tile, 내 수익, 숙제, 보스 수익, 숨은 스펙업, the item dictionary), and by the
// home Sunday picture route (app/api/sunday/art).
import "server-only";
import { createHash, createHmac } from "node:crypto";
import { headers } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase-admin";

/**
 * Short, stable tag of a value (an address, a member id) for a counter key or a stored mark (item_dict.first_by).
 * IPs are never stored as they are, and not as a plain hash either: there are only about four billion IPv4 addresses,
 * so a plain sha256 can be reversed by trying them all. The tag is keyed with the server secret (with its own label,
 * so it is never the same as anything the secret does for the API keys); without the secret (tests, a bare local
 * setup) it falls back to the plain hash.
 */
export function tag(value: string): string {
  const secret = process.env.MAPLE_KEY_SECRET;
  const mac = secret ? createHmac("sha256", secret).update(`tag:${value}`) : createHash("sha256").update(value);
  return mac.digest("hex").slice(0, 32);
}

/**
 * Visitor IP as reported by the platform. Vercel builds x-forwarded-for itself from the TCP connection and drops a
 * value the client sent, as long as Vercel is the outermost edge (no other proxy in front of it): see "Request
 * headers" in Vercel's documentation, https://vercel.com/docs/headers/request-headers. So the first entry is the
 * real client here and cannot be forged to dodge a limit or pose as another address. Behind another proxy this
 * would no longer hold, and the limits below would have to read that proxy's header instead.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/** `add` = how much this attempt counts for (default 1). */
export type Limit = { name: string; value: string; max: number; windowSeconds: number; add?: number };

/**
 * Counts one attempt against every limit and returns false when any is over. A database error also returns
 * false: when the counter is down nothing gets through. `ifDown: "allow"` is for a read-only page that never needed
 * the database (숨은 스펙업): there a counter that cannot be reached lets the attempt through instead of shutting
 * the page.
 */
export async function allowAttempt(limits: Limit[], { ifDown = "refuse" }: { ifDown?: "refuse" | "allow" } = {}): Promise<boolean> {
  const down = ifDown === "allow";
  try {
    const db = supabaseAdmin();
    const results = await Promise.all(
      limits.map((l) => db.rpc("counter_hit", { p_key: `${l.name}:${tag(l.value)}`, p_window_seconds: l.windowSeconds, p_add: l.add ?? 1 }))
    );
    if (results.some((r) => r.error || typeof r.data !== "number")) return down;
    return results.every((r, i) => (r.data as number) <= limits[i].max);
  } catch {
    return down;
  }
}

/** The window of every per-member limit of the member pages. */
export const TEN_MINUTES = 600;

/**
 * A member's calls of one page (`scope`): `count(what, memberId, max)` counts one against `<scope>:<what>` in ten
 * minutes. The name is the database counter's key: renaming one starts a new count.
 */
export function memberLimit(scope: string) {
  return (what: string, memberId: string, max: number) => allowAttempt([{ name: `${scope}:${what}`, value: memberId, max, windowSeconds: TEN_MINUTES }]);
}

/**
 * Takes back what one allowAttempt() counted for `limit`, for an attempt that turned out to cost nothing (an answer
 * that came from the cache). Best effort: a failure only leaves the attempt counted.
 */
export async function giveBack(limit: Limit): Promise<void> {
  try {
    await supabaseAdmin().rpc("counter_hit", { p_key: `${limit.name}:${tag(limit.value)}`, p_window_seconds: limit.windowSeconds, p_add: -(limit.add ?? 1) });
  } catch {
    // counted, which is the safe side
  }
}
