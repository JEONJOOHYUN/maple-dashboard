// 숨은 스펙업 · 길드 (user, 2026-11-19: "길드로도 검색되게" · "중요한 스킬들"). Server only.
// Guild name → the guild of that name in every world → each member's skill lines (checkSkills: the very lines the
// character view shows) and the main of its account group. Seven calls a member (id · basic · 0th-grade skills ·
// hyper passives · links · pets · union ranking — links and pets since 2026-11-20, the ranking since the same night)
// through nexonGetBulk, which keeps a search to 250 a second; a member's row is cached 3 hours like a character, so a
// guild looked at again costs nothing. Measured 2026-11-19 with four calls a member: 1,078 members = 4,346 calls (the
// biggest guild seen), 366 = 1,468.
import "server-only";
import { NexonError, nexonGet, nexonGetBulk, nexonUnionMain } from "@/lib/nexon/api";
import { SPEC_DATA, checkSkills, type SkillRaw } from "@/lib/spec/check";
import { cellOf, type Cell, type MemberRow } from "@/lib/spec/guild-table";
import { RULES_VERSION, SPEC_CACHE_SECONDS, cachedLiveOrDated, ocidOrNull, specTag } from "@/lib/spec/load";

/** Every world the API takes (2026-11-19: guild/id refuses any other name with OPENAPI00004 — 핼리오스, not 헬리오스). */
const WORLDS = ["스카니아", "베라", "루나", "제니스", "크로아", "유니온", "엘리시움", "이노시스", "레드", "오로라", "아케인", "노바", "에오스", "핼리오스", "챌린저스", "챌린저스2", "챌린저스3", "챌린저스4"];

const GUILD_CACHE_SECONDS = 30 * 60;
/** Members checked at the same time: few enough that members finish one after another (the bar moves steadily). */
const MEMBERS_AT_ONCE = 25;
/** Members per streamed piece of the result. */
const CHUNK = 10;

/**
 * count = characters; users = accounts, the in-game member count (가몽 2026-11-20: 366 · 137), null for some guilds.
 * asOf = the day the member list is of ("2026-11-19") when it is not live: NEXON under maintenance.
 */
export type GuildHit = { world: string; name: string; level: number; master: string; count: number; users: number | null; members: string[]; asOf?: string };

type GuildBasic = {
  world_name?: string;
  guild_name?: string;
  guild_level?: number;
  guild_master_name?: string;
  guild_member_count?: number;
  guild_user_count?: number | null;
  guild_member?: string[];
};

/**
 * The name in every world, together (18 calls) → the guilds found, most members first. Errors are thrown (not cached).
 * With a date: the guilds as of that day (the name → id lookup has no date and is asked as usual).
 */
async function lookUp(name: string, date?: string): Promise<GuildHit[]> {
  const ids = await Promise.all(
    WORLDS.map(async (world) => ({ world, id: (await nexonGet<{ oguild_id: string | null }>("guild/id", { guild_name: name, world_name: world })).oguild_id })),
  );
  const found = ids.filter((x): x is { world: string; id: string } => !!x.id);
  const hits = await Promise.all(
    found.map(async ({ world, id }) => {
      const g = await nexonGet<GuildBasic>("guild/basic", date ? { oguild_id: id, date } : { oguild_id: id });
      // Each name once: a name is a row (and its key) on the page.
      const members = [...new Set((g.guild_member ?? []).filter((m): m is string => typeof m === "string" && !!m))];
      const users = typeof g.guild_user_count === "number" && g.guild_user_count > 0 ? g.guild_user_count : null;
      return { world: g.world_name ?? world, name: g.guild_name ?? name, level: g.guild_level ?? 0, master: g.guild_master_name ?? "", count: members.length, users, members, ...(date ? { asOf: date } : {}) };
    }),
  );
  return hits.sort((a, b) => b.count - a.count || WORLDS.indexOf(a.world) - WORLDS.indexOf(b.world));
}

/**
 * Guilds of this name (names are case-sensitive in the API), cached half an hour. Under maintenance: the guilds as of
 * yesterday, kept apart from the live ones so they are never served once live data is back.
 */
export function findGuilds(name: string): Promise<GuildHit[]> {
  const key = name.trim();
  return cachedLiveOrDated("spec-guild", ["2", key], GUILD_CACHE_SECONDS, undefined, (date) => lookUp(key, date));
}

// Bump when a member's row changes shape, so rows cached in the old shape are not served.
const ROW_VERSION = "5";

/** With a date: that day's data instead of live, for when NEXON is under maintenance. */
async function loadMember(name: string, eventSkills: string[], date?: string): Promise<MemberRow> {
  const ocid = await ocidOrNull(name, nexonGetBulk);
  if (!ocid) return { ok: false, name, reason: "notFound" };
  const q: Record<string, string> = date ? { ocid, date } : { ocid };
  // The ranking only groups the member under its main: when it does not answer (refused even after the retries, an
  // error, a lost connection) the member is shown on its own instead of failing the whole row, and the row is kept a
  // few minutes only (SHORT_CACHE_SECONDS), so the grouping comes back with the next look. A daily quota spent would
  // fail the other five calls of the row as well, so it still ends as a failed row (not cached).
  let mainLost = false;
  const [basic, skill0, hyperPassive, link, pet, main] = await Promise.all([
    nexonGetBulk<SkillRaw["basic"] & { access_flag?: string }>("character/basic", q),
    nexonGetBulk<SkillRaw["skill0"]>("character/skill", { ...q, character_skill_grade: "0" }),
    nexonGetBulk<SkillRaw["hyperPassive"]>("character/skill", { ...q, character_skill_grade: "hyperpassive" }),
    nexonGetBulk<SkillRaw["link"]>("character/link-skill", q),
    nexonGetBulk<SkillRaw["pet"]>("character/pet-equipment", q),
    // The ranking is dated already. Under maintenance it may not answer either: expected then, the row is kept as long
    // as the rest of yesterday's data.
    nexonUnionMain(ocid, nexonGetBulk).catch((e: unknown) => {
      if (!(date && e instanceof NexonError && e.kind === "maintenance")) mainLost = true;
      return null;
    }),
  ]);
  // Never logged in since the API began (2023-12): empty fields, like the character view's "not found".
  if (!basic?.character_class) return { ok: false, name, reason: "notFound" };
  const cells = checkSkills({ basic, skill0, hyperPassive, link: link ?? {}, pet: pet ?? {} }, SPEC_DATA, eventSkills)
    .map(cellOf)
    .filter((c): c is Cell => !!c);
  return {
    ok: true,
    name: basic.character_name || name,
    level: basic.character_level,
    cls: basic.character_class,
    known: Object.hasOwn(SPEC_DATA.classes, basic.character_class),
    // NEXON's flag: logged in within the last 7 days.
    recent: basic.access_flag === "true",
    main,
    cells,
    ...(date ? { asOf: date } : {}),
    ...(mainLost ? { mainLostAt: Date.now() } : {}),
  };
}

/**
 * A member's row, cached 3 hours under the same tag as the character ("다시 조회" there drops this too); a row whose
 * ranking did not answer only SHORT_CACHE_SECONDS. A member not found keeps the 3 hours: its name comes from NEXON's own
 * member list, and a guild of long-gone characters would otherwise send their calls again every few minutes.
 */
function memberRow(name: string, eventSkills: string[]): Promise<MemberRow> {
  const key = name.trim();
  // Yesterday's row is kept apart and only briefly, so it is never served once live data is back.
  return cachedLiveOrDated(
    "spec-guild-member",
    [ROW_VERSION, RULES_VERSION, SPEC_DATA.updated, eventSkills.join("|"), key],
    SPEC_CACHE_SECONDS,
    ["spec-check", specTag(key)],
    (date) => loadMember(key, eventSkills, date),
    (r) => (r.ok ? r.mainLostAt : undefined),
  );
}

/**
 * Every member checked, MEMBERS_AT_ONCE at a time in guild order, handed out as pieces of CHUNK members: the page
 * streams each piece as it is done. A member that fails (quota, network) comes back as failed; nothing throws.
 */
export function checkMembers(members: string[], eventSkills: string[]): Promise<MemberRow[]>[] {
  const results: Promise<MemberRow>[] = [];
  const starts: (() => void)[] = [];
  let running = 0;
  let next = 0;
  const startNext = () => {
    while (running < MEMBERS_AT_ONCE && next < starts.length) {
      running++;
      starts[next++]();
    }
  };
  for (const name of members) {
    results.push(
      new Promise<void>((go) => starts.push(go))
        .then(() => memberRow(name, eventSkills))
        .catch((): MemberRow => ({ ok: false, name, reason: "failed" }))
        .finally(() => {
          running--;
          startNext();
        }),
    );
  }
  startNext();
  const pieces: Promise<MemberRow[]>[] = [];
  for (let i = 0; i < results.length; i += CHUNK) pieces.push(Promise.all(results.slice(i, i + CHUNK)));
  return pieces;
}
