// "직접 고르기": the homework a member counts, on top of what is on the character's in-game scheduler. A pick
// rewrites the scheduler answer's own registration flag, so everything that reads the answer (thin answers filled
// in, account-wide homework, boss rows) counts it the same way as a row registered in the game. Only picks that
// differ from the game are kept (lib/homework/task-list.ts withEdits): a row the member never touched follows the
// game when it changes there.
import type { HomeworkState, SchedulerContent } from "./model.ts";
import type { SchedulerBoss } from "../revenue/calc.ts";

export type ContentList = "daily" | "weekly";
export type BossCycle = "bossDaily" | "bossWeekly" | "bossMonthly";
/**
 * key → what the member wants. Contents: `daily|<name>` / `weekly|<name>` → counted or not. Bosses:
 * `<cycle>|<name>` → the difficulty as NEXON writes it ("hard"), "" = none. Names are NEXON's `content_name`.
 */
export type Picks = Record<string, boolean | string>;

const LISTS = { daily: "daily_contents", weekly: "weekly_contents" } as const;
const LIST_KINDS = ["daily", "weekly"] as const satisfies ContentList[];
const CYCLES: readonly string[] = ["bossDaily", "bossWeekly", "bossMonthly"] satisfies BossCycle[];

export const contentPick = (list: ContentList, name: string) => `${list}|${name}`;
export const bossPick = (cycle: string, name: string) => `${cycle}|${name}`;
/** The two halves of a key; null when it is not one of ours (a stored value is checked before it is used). */
export function splitPick(key: string): { kind: ContentList | BossCycle; name: string } | null {
  const bar = key.indexOf("|");
  const kind = key.slice(0, bar);
  const name = key.slice(bar + 1);
  if (bar < 1 || !name) return null;
  return kind in LISTS || CYCLES.includes(kind) ? { kind: kind as ContentList | BossCycle, name } : null;
}

const sameDiff = (a: string | undefined, b: string) => (a ?? "").toLowerCase() === b.toLowerCase();
const flag = (on: boolean) => (on ? "true" : "false");

/** What the game has registered, as picks: every content row on the scheduler and the difficulty of every boss on it. */
export function gamePicks(state: HomeworkState | null | undefined): Picks {
  const out: Picks = {};
  if (!state) return out;
  for (const list of LIST_KINDS)
    for (const c of state[LISTS[list]] ?? []) if (c.content_name && c.registration_flag === "true") out[contentPick(list, c.content_name)] = true;
  for (const b of state.boss_contents ?? [])
    if (b.content_name && b.cycle && b.difficulty && b.registration_flag === "true") out[bossPick(b.cycle, b.content_name)] = b.difficulty;
  return out;
}

/**
 * The answer as if the picks were on the in-game scheduler. A picked row the answer leaves out (a thin answer after
 * a reset, or a row NEXON dropped) is added as not done, so it shows as left rather than not at all. No picks = the
 * same object (boss rows are kept per answer object: lib/revenue/calc.ts bossRows).
 */
export function applyPicks(state: HomeworkState, picks: Picks): HomeworkState {
  const keys = Object.keys(picks);
  if (!keys.length) return state;
  const out: HomeworkState = { ...state };
  for (const list of LIST_KINDS) {
    const field = LISTS[list];
    const seen = new Set<string>();
    const rows: SchedulerContent[] = (state[field] ?? []).map((c) => {
      const pick = c.content_name === undefined ? undefined : picks[contentPick(list, c.content_name)];
      if (c.content_name) seen.add(c.content_name);
      return typeof pick === "boolean" ? { ...c, registration_flag: flag(pick) } : c;
    });
    for (const key of keys) {
      const p = splitPick(key);
      if (p?.kind === list && picks[key] === true && !seen.has(p.name)) rows.push({ content_name: p.name, type: "quest", registration_flag: "true", quest_state: "0", now_count: 0, max_count: 0 });
    }
    if (state[field] || rows.length) out[field] = rows;
  }
  const had = new Set<string>();
  const bosses: SchedulerBoss[] = (state.boss_contents ?? []).map((b) => {
    if (!b.content_name || !b.cycle) return b;
    const pick = picks[bossPick(b.cycle, b.content_name)];
    if (typeof pick !== "string") return b;
    const on = pick !== "" && sameDiff(b.difficulty, pick);
    if (on) had.add(bossPick(b.cycle, b.content_name));
    return { ...b, registration_flag: flag(on) };
  });
  for (const key of keys) {
    const p = splitPick(key);
    const diff = picks[key];
    if (p && CYCLES.includes(p.kind) && typeof diff === "string" && diff && !had.has(key))
      bosses.push({ content_name: p.name, difficulty: diff, cycle: p.kind, registration_flag: "true", complete_flag: "false", list_order_no: Number.MAX_SAFE_INTEGER });
  }
  if (state.boss_contents || bosses.length) out.boss_contents = bosses;
  return out;
}
