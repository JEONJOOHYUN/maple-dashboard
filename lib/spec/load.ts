// Server only: nickname → NEXON Open API responses (15 calls, fired together) → checkSpec result,
// cached 3 hours per nickname so the same character is not fetched again ("not found" and partial results 5 minutes).
import { unstable_cache } from "next/cache";
import { NexonError, liveOrYesterday, nexonGet, nexonOcid } from "@/lib/nexon/api";
import { eventNoticeList } from "@/lib/nexon/event-notices";
import { SPEC_DATA, checkSpec, type SpecRaw, type SpecResult } from "@/lib/spec/check";
import { eventSkillNames } from "@/lib/spec/event-skill";

export const SPEC_CACHE_SECONDS = 3 * 60 * 60;
// A result made from a past day's data (NEXON under maintenance) is kept only this long, and only looked at when live
// data is refused: the moment maintenance ends the live result takes over.
const DATED_CACHE_SECONDS = 30 * 60;
/**
 * A result that may change any minute is used only this long: "not found" (a character that just logged in for the first
 * time, a name just changed) or one missing a part because a call failed. Five minutes still keeps a name typed again
 * and again from going to NEXON each time.
 */
export const SHORT_CACHE_SECONDS = 5 * 60;
// Bump when check.ts rules change so cached results from older rules are not served (the guild view's too).
export const RULES_VERSION = "18";

/** One tag per nickname, so "다시 조회" drops only that character's saved result. */
export const specTag = (name: string) => `spec-check:${name.trim()}`;

/**
 * `load` cached live for `seconds` under `[name, ...parts]`; while NEXON is under maintenance, a past day's data under
 * `[name-dated, ...parts, date]` for DATED_CACHE_SECONDS only, so it is never served once live data is back. One place
 * for the character, its guild's members and the guild lookup (lib/spec/guild.ts), which all cache the same way.
 *
 * `shortAt` marks a result kept only SHORT_CACHE_SECONDS (it gives the time the result was made). unstable_cache fixes
 * how long an entry lives when it is defined, and a tag cannot be dropped during a render, so such a result stays in its
 * entry but is not used past its five minutes: the load runs again under a key of the current five minutes instead
 * (a second entry, the same tags, so "다시 조회" drops both). A key's five minutes end before its entry would go stale.
 */
export function cachedLiveOrDated<T>(
  name: string,
  parts: string[],
  seconds: number,
  tags: string[] | undefined,
  load: (date?: string) => Promise<T>,
  shortAt?: (result: T) => number | undefined,
): Promise<T> {
  const keep = async (key: string[], revalidate: number, run: () => Promise<T>): Promise<T> => {
    const got = await unstable_cache(run, key, { revalidate, tags })();
    const at = shortAt?.(got);
    if (at === undefined || Date.now() - at < SHORT_CACHE_SECONDS * 1000) return got;
    const window = String(Math.floor(Date.now() / (SHORT_CACHE_SECONDS * 1000)));
    return unstable_cache(run, [`${key[0]}-short`, ...key.slice(1), window], { revalidate: SHORT_CACHE_SECONDS, tags })();
  };
  const live = () => keep([name, ...parts], seconds, () => load());
  const dated = (date: string) => keep([`${name}-dated`, ...parts, date], DATED_CACHE_SECONDS, () => load(date));
  return liveOrYesterday(live, dated);
}

/** The character's ocid, or null when NEXON has no character of that name (any other error is thrown). */
export async function ocidOrNull(name: string, get?: Parameters<typeof nexonOcid>[1]): Promise<string | null> {
  try {
    return await nexonOcid(name, get);
  } catch (e) {
    if (e instanceof NexonError && e.kind === "notFound") return null;
    throw e;
  }
}

/** Parts of the check that may fail on their own: the rest still stands, their checks are skipped. */
export type SpecPart = "cash" | "otherStat";

/**
 * asOf = the day (KST, "2026-11-19") the data is of, when it is not live. missing = parts whose call failed (the result
 * is then kept only SHORT_CACHE_SECONDS). at = when it was made, for "not found" too (kept as briefly).
 */
type Loaded = { ok: true; result: SpecResult; at: number; asOf?: string; missing?: SpecPart[] } | { ok: false; kind: "notFound"; at: number };

/**
 * Not found, or a part missing: kept only SHORT_CACHE_SECONDS. A "not found" saved before it carried a time counts as
 * old, so it is not served for its remaining hours.
 */
const shortLived = (r: Loaded) => (!r.ok ? (r.at ?? 0) : r.missing?.length ? r.at : undefined);

/** With a date: that day's data instead of live (the name → ocid lookup has no date and is asked as usual). */
async function load(name: string, eventSkills: string[], date?: string): Promise<Loaded> {
  const ocid = await ocidOrNull(name);
  if (!ocid) return { ok: false, kind: "notFound", at: Date.now() };
  const q: Record<string, string> = date ? { ocid, date } : { ocid };
  const get = <K extends keyof SpecRaw>(path: string, extra: Record<string, string> = {}) =>
    nexonGet<SpecRaw[K]>(path, { ...q, ...extra });
  // Fired together: with the service-stage key nothing spaces them (a development-stage key falls back to 220 ms
  // between starts, see lib/nexon/api.ts).
  const [basic, skill0, hyperPassive, vmatrix, propensity, artifact, equipment, hyper, link, ability, pet, symbol, cash, otherStat] = await Promise.all([
    get<"basic">("character/basic"),
    get<"skill0">("character/skill", { character_skill_grade: "0" }),
    get<"hyperPassive">("character/skill", { character_skill_grade: "hyperpassive" }),
    get<"vmatrix">("character/vmatrix"),
    get<"propensity">("character/propensity"),
    get<"artifact">("user/union-artifact"),
    get<"equipment">("character/item-equipment"),
    get<"hyper">("character/hyper-stat"),
    get<"link">("character/link-skill"),
    get<"ability">("character/ability"),
    get<"pet">("character/pet-equipment"),
    get<"symbol">("character/symbol-equipment"),
    // Periods and 마스터라벨 플러스 only: when these two fail the rest of the check still stands (their checks are skipped).
    get<"cash">("character/cashitem-equipment").catch(() => undefined),
    get<"otherStat">("character/other-stat").catch(() => undefined),
  ]);
  const missing: SpecPart[] = [...(cash ? [] : ["cash" as const]), ...(otherStat ? [] : ["otherStat" as const])];
  const raw: SpecRaw = { basic, skill0, hyperPassive, vmatrix, propensity, artifact, equipment, hyper, link, ability, pet, symbol, cash, otherStat };
  // A character that never logged in after the API started (2023-12) comes back with empty fields.
  if (!raw.basic?.character_class) return { ok: false, kind: "notFound", at: Date.now() };
  return {
    ok: true,
    result: checkSpec(raw, new Date(), SPEC_DATA, eventSkills),
    at: Date.now(),
    ...(date ? { asOf: date } : {}),
    ...(missing.length ? { missing } : {}),
  };
}

/**
 * The running event's skills ("보약"), from the event notices the home page reads too (one cache, half an hour). Without
 * the notices the event skill is simply not asked for.
 */
export async function currentEventSkills(): Promise<string[]> {
  return eventSkillNames(await eventNoticeList().catch(() => []), Date.now());
}

/**
 * Errors (quota, network) are thrown, so they are not cached; "not found" and a result missing a part are cached for
 * SHORT_CACHE_SECONDS only.
 * While NEXON is under maintenance the result comes from yesterday's data (user, 2026-11-20), marked with `asOf`.
 */
export async function getSpec(name: string): Promise<Loaded> {
  const key = name.trim();
  const eventSkills = await currentEventSkills();
  return cachedLiveOrDated(
    "spec-check",
    [RULES_VERSION, SPEC_DATA.updated, eventSkills.join("|"), key],
    SPEC_CACHE_SECONDS,
    ["spec-check", specTag(key)],
    (date) => load(key, eventSkills, date),
    shortLived,
  );
}
