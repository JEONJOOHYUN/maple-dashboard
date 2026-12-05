// The rows the "숙제 고르기" editor lists for one character, and the check of what it sends back: both from the same
// list, so the editor can only send a row it was shown. The catalog gives the game's order, who shares a row and its
// level; the character's answer adds any row the catalog does not know yet (an update's new content) at the end of
// its section, and says what the game has registered.
import { BOSS_SECTIONS, CONTENT_SECTIONS, type Scope } from "./catalog.ts";
import { shortName, type HomeworkState } from "./model.ts";
import { bossPick, contentPick, gamePicks, splitPick, type BossCycle, type ContentList, type Picks } from "./picks.ts";
import { DIFFICULTY, diffName } from "../revenue/data.ts";

export type TaskTab = "daily" | "weekly" | "boss";
/** A difficulty as NEXON writes it, and as the page names it. */
export type Diff = { id: string; label: string };
export type TaskRow = {
  key: string;
  name: string;
  level?: number;
  /** Contents only. */
  scope?: Scope;
  /** Bosses only, easiest first. */
  diffs?: Diff[];
  /** What the game has: counted or not, or the boss difficulty registered ("" = none). */
  game: boolean | string;
};
export type TaskSection = { id: string; title: string; rows: TaskRow[] };
export type TaskList = Record<TaskTab, TaskSection[]>;

const DIFF_ORDER = Object.keys(DIFFICULTY);
const diffsOf = (ids: Iterable<string>): Diff[] =>
  [...new Set(ids)].sort((a, b) => DIFF_ORDER.indexOf(a) - DIFF_ORDER.indexOf(b)).map((id) => ({ id, label: diffName(id) }));

/**
 * The editor's rows for one character's (filled) answer. `picks` = what the member picked before: a picked row, or a
 * picked boss difficulty, neither the catalog nor today's answer has (a thin answer drops unregistered rows) is listed
 * too, so saving keeps it.
 */
export function taskList(state: HomeworkState, picks: Picks = {}): TaskList {
  const game = gamePicks(state);
  const gameDiff = (key: string) => String(game[key] ?? "").toLowerCase();
  const contents = (list: ContentList, field: "daily_contents" | "weekly_contents"): TaskSection[] => {
    const sections = CONTENT_SECTIONS[list].map((s, i): TaskSection => ({
      id: `${list}|${i}`,
      title: s.title,
      rows: s.rows.map((r) => {
        const key = contentPick(list, r.name);
        return { key, name: shortName(r.name), level: r.level, scope: r.scope, game: game[key] === true };
      }),
    }));
    const known = new Set(CONTENT_SECTIONS[list].flatMap((s) => s.rows.map((r) => r.name)));
    for (const c of state[field] ?? []) {
      if (!c.content_name || known.has(c.content_name)) continue;
      known.add(c.content_name);
      const key = contentPick(list, c.content_name);
      sections[sections.length - 1].rows.push({ key, name: shortName(c.content_name), game: game[key] === true });
    }
    return sections;
  };
  const offered = new Map<string, string[]>();
  for (const b of state.boss_contents ?? []) {
    if (!b.content_name || !b.cycle || !b.difficulty) continue;
    const key = bossPick(b.cycle, b.content_name);
    offered.set(key, [...(offered.get(key) ?? []), b.difficulty.toLowerCase()]);
  }
  const boss = BOSS_SECTIONS.map((s): TaskSection => {
    const rows = s.rows.map((r): TaskRow => {
      const key = bossPick(s.cycle, r.name);
      return { key, name: r.name, level: r.level, diffs: diffsOf([...r.diffs, ...(offered.get(key) ?? [])]), game: gameDiff(key) };
    });
    const known = new Set(rows.map((r) => r.key));
    for (const [key, ids] of offered) {
      if (known.has(key) || !key.startsWith(`${s.cycle}|`)) continue;
      rows.push({ key, name: key.slice(s.cycle.length + 1), diffs: diffsOf(ids), game: gameDiff(key) });
    }
    return { id: s.cycle satisfies BossCycle, title: s.title, rows };
  });
  const list: TaskList = { daily: contents("daily", "daily_contents"), weekly: contents("weekly", "weekly_contents"), boss };
  const listed = rowsOf(list);
  for (const [key, value] of Object.entries(picks)) {
    const p = splitPick(key);
    const row = listed.get(key);
    if (!p) continue;
    if (p.kind === "daily" || p.kind === "weekly") {
      if (!row) list[p.kind].at(-1)?.rows.push({ key, name: shortName(p.name), game: false });
    } else if (typeof value === "string" && value) {
      if (!row) list.boss.find((s) => s.id === p.kind)?.rows.push({ key, name: p.name, diffs: diffsOf([value]), game: "" });
      else if (row.diffs && !row.diffs.some((d) => d.id === value)) row.diffs = diffsOf([...row.diffs.map((d) => d.id), value]);
    }
  }
  return list;
}

/** Every row of a list by its key. */
const rowsOf = (list: TaskList) => new Map(Object.values(list).flatMap((sections) => sections.flatMap((s) => s.rows.map((r) => [r.key, r] as const))));

const LISTED = new Set(BOSS_SECTIONS.flatMap((s) => s.rows.map((r) => bossPick(s.cycle, r.name))));

/**
 * An answer as the server keeps it: what the pages and the editor read. A boss row neither registered nor cleared is
 * left out (some 70 of 82, most of the answer): picked later, `applyPicks` adds it as not done, which is what it was.
 * A boss the catalog does not list stays, so the editor can still offer it.
 */
export const keptState = (s: HomeworkState): HomeworkState => ({
  character_level: s.character_level,
  daily_contents: s.daily_contents,
  weekly_contents: s.weekly_contents,
  boss_contents: s.boss_contents?.filter((b) => b.registration_flag === "true" || b.complete_flag === "true" || !LISTED.has(bossPick(b.cycle ?? "", b.content_name ?? ""))),
  weekly_boss_clear_count: s.weekly_boss_clear_count,
  weekly_boss_clear_limit_count: s.weekly_boss_clear_limit_count,
});

/** At most this many edits a save: every row of the list (about 110) with room to spare. */
const MAX_EDITS = 200;

/**
 * The rows the editor changed, checked: only rows of `list`, each with its own kind of value (counted or not; one of
 * its difficulties or ""). A value equal to the game's is kept: it sets the row back to following the game.
 */
export function cleanEdits(raw: unknown, list: TaskList): Picks {
  const out: Picks = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const rows = rowsOf(list);
  for (const [key, value] of Object.entries(raw).slice(0, MAX_EDITS)) {
    const row = rows.get(key);
    if (row && (row.diffs ? typeof value === "string" && (value === "" || row.diffs.some((d) => d.id === value)) : typeof value === "boolean")) out[key] = value;
  }
  return out;
}

/**
 * Kept picks with the editor's edits laid over them, row by row: a row set back to what the game has is dropped (it
 * follows the game again), a row not edited stays as kept. Laid over the picks as they are when the save lands, so
 * two saves at once each keep the other's rows.
 */
export function withEdits(kept: Picks | undefined, edits: Picks, list: TaskList): Picks {
  const rows = rowsOf(list);
  const out: Picks = { ...kept };
  for (const [key, value] of Object.entries(edits)) {
    if (value === rows.get(key)?.game) delete out[key];
    else out[key] = value;
  }
  return out;
}
