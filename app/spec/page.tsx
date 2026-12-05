import type { Metadata } from "next";
import { guildView, lookupFailure } from "@/app/spec/guild-view";
import { GuildCheck } from "@/components/spec/guild-check";
import { SpecCheck, type SpecView } from "@/components/spec/spec-check";
import { MAX_CHARACTER_NAME } from "@/lib/spec/guild-table";
import { allowAttempt, clientIp, giveBack, type Limit } from "@/lib/rate-limit";
import { getSpec } from "@/lib/spec/load";

export const metadata: Metadata = { title: "숨은 스펙업" };

// Outside hyper stat calculator, opened for the character (user, 2026-11-16). Its address lives in the
// HYPER_OPTIMIZER_URL environment variable, not in this public repo; unset = no link.
function optimizerLink(name: string): string | null {
  const base = process.env.HYPER_OPTIMIZER_URL?.trim();
  if (!base) return null;
  try {
    const url = new URL(base);
    url.searchParams.set("name", name);
    url.searchParams.set("preset", "00000");
    return url.toString();
  } catch {
    return null;
  }
}

type Param = string | string[] | undefined;
type Props = { searchParams: Promise<{ name?: Param; guild?: Param; world?: Param; tab?: Param }> };

const one = (v: Param) => (Array.isArray(v) ? v[0] : v ?? "").trim();

// Characters one address may look up fresh in 10 minutes. A fresh lookup makes 15 NEXON calls (the ocid, then 14 at once in lib/spec/load.ts); one served from the
// 3-hour cache makes none and is given back, so reading results again (or opening a shared link) does not count.
// 40 is far above a person typing names (one every 15 seconds for 10 minutes) and keeps one address from draining
// the key's daily NEXON allowance, which every tool of the site shares (15 calls x 40 = 600 per 10 minutes at most).
const FRESH_LOOKUPS_PER_10_MIN = 40;

async function view(name: string): Promise<SpecView> {
  if (!name) return { kind: "empty" };
  if (name.length > MAX_CHARACTER_NAME || /\s/.test(name)) return { kind: "notFound", name };
  // Whether the answer is in the cache is only known after asking, so every lookup is counted first and one that
  // came from the cache is given back. Counting first holds even when many lookups arrive at once. Over the limit
  // the page says to wait; a counter that cannot be reached lets the lookup through (this page never needed the
  // database before the limit, and must not go down with it).
  const limit: Limit = { name: "spec:person", value: await clientIp(), max: FRESH_LOOKUPS_PER_10_MIN, windowSeconds: 600 };
  if (!(await allowAttempt([limit], { ifDown: "allow" }))) return { kind: "limit", name };
  const asked = Date.now();
  try {
    const got = await getSpec(name);
    // A result made before this request came from the cache and cost NEXON nothing. A "not found" stays counted
    // (it carries no time, and finding out cost a call).
    if (got.ok && got.at < asked) await giveBack(limit);
    if (!got.ok) return { kind: "notFound", name };
    return { kind: "result", result: got.result, at: got.at, asOf: got.asOf, optimizer: optimizerLink(got.result.name) };
  } catch (e) {
    return lookupFailure(e, name, "spec-check");
  }
}

export default async function SpecPage({ searchParams }: Props) {
  const q = await searchParams;
  // 길드 tab (user, 2026-11-19): ?tab=guild, or a guild name with its world once picked.
  const guild = one(q.guild);
  if (guild || one(q.tab) === "guild") {
    const world = one(q.world);
    return <GuildCheck key={`${guild}@${world}`} name={guild} view={await guildView(guild, world)} />;
  }
  const name = one(q.name);
  return <SpecCheck key={name} name={name} view={await view(name)} />;
}
