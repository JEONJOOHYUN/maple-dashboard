// A character that has not logged in since the last reset gets a thin scheduler answer from NEXON: a couple of boss
// rows (the cleared ones) and one daily row, where a full answer lists every boss (82 rows) and every daily content
// (18), each with whether it is on the in-game scheduler. Read as it comes, a thin answer has nothing registered, so
// the character showed as "다 끝남" right after a reset (2026-11-26, checked against 14 days of real answers: the
// weekly rows come whole either way). The registrations are taken from the character's latest full answer of the
// last 14 days (what NEXON keeps); whether a row is done still comes from today's answer — a row it leaves out has
// not been done since the reset. Shared by the homework server, the member's boss revenue and a browser key's.
// Right after the daily reset even a full answer has no daily homework registered for a while (00:13 on 2026-12-06,
// all six characters: no daily rows, or 18 with none flagged; the date already today's): its daily list is filled
// the same way, and the page says NEXON has not caught up.
import { addDays, kstDate } from "../kst.ts";
import type { HomeworkState, SchedulerContent } from "./model.ts";
import type { SchedulerBoss } from "../revenue/calc.ts";

/** One character's scheduler: today's, or a past day's (NEXON keeps 14). Path and query, for the server's and the browser's callers. */
export const schedulerAsk = (ocid: string, date?: string): [string, Record<string, string>] => ["scheduler/character-state", date ? { ocid, date } : { ocid }];

/** A full answer lists every boss (82 in 2026-11); a thin one a few. */
const FULL_BOSS_ROWS = 20;
/** How far back NEXON answers for a date. */
export const LOOK_BACK_DAYS = 14;

export const isThin = (s: HomeworkState | null | undefined): boolean => !!s && (s.boss_contents?.length ?? 0) < FULL_BOSS_ROWS;

/**
 * The part of a full answer that fills a thin one: the registered rows of the two lists a thin answer drops (a tenth
 * of the answer), and the weekly boss limit (a thin answer says 0).
 */
export type Registrations = Pick<HomeworkState, "boss_contents" | "daily_contents" | "weekly_boss_clear_limit_count">;
const onSchedule = (row: { registration_flag?: string }) => row.registration_flag === "true";
/** No daily homework registered in this answer: NEXON has not filled the day's list yet, or none is on the scheduler. */
export const dailyPending = (s: HomeworkState): boolean => !(s.daily_contents ?? []).some(onSchedule);
/** An answer that takes its registrations from the latest full one. */
export const needsFill = (s: HomeworkState): boolean => isThin(s) || dailyPending(s);
/**
 * NEXON left the daily list of a full answer empty while the character does have daily homework (`full` says so).
 * A thin answer is a character not in since the reset: waiting would not change it, so it is not NEXON being behind.
 */
export const dailyBehind = (today: HomeworkState, full: Registrations | null): boolean => !isThin(today) && dailyPending(today) && (full?.daily_contents?.length ?? 0) > 0;
export const registrationsOf = (s: HomeworkState): Registrations => ({
  boss_contents: (s.boss_contents ?? []).filter(onSchedule),
  daily_contents: (s.daily_contents ?? []).filter(onSchedule),
  weekly_boss_clear_limit_count: s.weekly_boss_clear_limit_count,
});

const contentKey = (c: SchedulerContent) => c.content_name ?? "";
const bossKey = (b: SchedulerBoss) => `${b.content_name}|${b.difficulty}|${b.cycle}`;
const notDone = (c: SchedulerContent): SchedulerContent => ({ ...c, now_count: 0, quest_state: c.type === "quest" ? "0" : c.quest_state });
const notCleared = (b: SchedulerBoss): SchedulerBoss => ({ ...b, complete_flag: "false" });

/**
 * The full answer's rows, each as today's answer has it (kept registered when either says so), or not done when today
 * leaves it out; rows only today has are kept too.
 */
function merged<T>(full: T[], today: T[], key: (row: T) => string, reset: (row: T) => T, flag: (row: T) => string | undefined): T[] {
  const now = new Map(today.map((row) => [key(row), row]));
  const out = full.map((row) => {
    const mine = now.get(key(row));
    if (!mine) return reset(row);
    now.delete(key(row));
    return flag(row) === "true" && flag(mine) !== "true" ? { ...mine, registration_flag: "true" } : mine;
  });
  return [...out, ...now.values()];
}

/**
 * Today's answer with the registrations of a full one: a thin answer gets its bosses and dailies back, a full answer
 * whose daily list NEXON has not filled yet gets its dailies only (its own boss list stands: a boss taken off the
 * in-game scheduler since must stay off). Anything else, or nothing to fill from, comes back as it is.
 */
export function fillThin(today: HomeworkState, full: Registrations | null): HomeworkState {
  if (!full || !needsFill(today)) return today;
  const flag = (row: { registration_flag?: string }) => row.registration_flag;
  const daily = merged(full.daily_contents ?? [], today.daily_contents ?? [], contentKey, notDone, flag);
  if (!isThin(today)) return { ...today, daily_contents: daily };
  return {
    ...today,
    boss_contents: merged(full.boss_contents ?? [], today.boss_contents ?? [], bossKey, notCleared, flag),
    daily_contents: daily,
    weekly_boss_clear_limit_count: today.weekly_boss_clear_limit_count || full.weekly_boss_clear_limit_count,
  };
}

/** One past day's answer, or the kind of refusal NEXON gave (the caller's own names: "busy", "badKey", …). */
type DayAnswer = { body: HomeworkState } | { kind: string };

/**
 * The days asked first: right after a reset the latest full day is yesterday, or the day before while NEXON is
 * still filling yesterday. A character whose two last days are thin has not been in for longer, often for more than
 * a week (measured 2026-12-04: of nine thin characters two were full nine days back, seven on no day).
 */
const NEAR_DAYS = 2;

/**
 * The latest full answer before today, the newest day winning. The days are asked in two goes, each all at once:
 * the two nearest, then the rest. One after another, a character away for nine days waited nine answers in a row
 * (2.5 s; all fourteen 3.8 s) for about as many calls as asking the rest together costs (0.37 s, none refused).
 * Read newest first, as if asked one by one: two refusals are skipped, yesterday's "busy" (NEXON fills the day
 * before until early morning) and any on the oldest day (it may be past what NEXON keeps); any other before a
 * full day — the network, maintenance, the key, the quota — throws: that is not "none found", so the caller does
 * not keep it and asks again. null = none of the last 14 days was full.
 */
export async function latestFull(now: number, day: (date: string) => Promise<DayAnswer>): Promise<Registrations | null> {
  const today = kstDate(now);
  for (const [from, to] of [[1, NEAR_DAYS], [NEAR_DAYS + 1, LOOK_BACK_DAYS]]) {
    const answers = await Promise.all(Array.from({ length: to - from + 1 }, (_, i) => day(addDays(today, -(from + i)))));
    for (const [i, got] of answers.entries()) {
      const back = from + i;
      if ("body" in got) {
        if (!isThin(got.body)) return registrationsOf(got.body);
      } else if (!((back === 1 && got.kind === "busy") || back === LOOK_BACK_DAYS)) throw new Error(got.kind);
    }
  }
  return null;
}
