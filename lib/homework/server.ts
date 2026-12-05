// A member's homework, read on the server: the keys kept for the member are opened here and never leave it.
// NEXON is asked with the member's own key (the scheduler only answers for the key owner's characters). Members are
// told to register a service-stage key, so the characters are asked together; a key that refuses that (a
// development-stage one: 5 calls a second, 1,000 a day) is asked one at a time from then on (lib/nexon/open-api.ts).
// Every answer is kept: the scheduler per character for a few minutes (picking one more character costs one call),
// the character list per account for an hour.
import "server-only";
import { unstable_cache } from "next/cache";
import { cookies } from "next/headers";
import { ask, openMemberKey, type KeyProblem } from "@/lib/auth/nexon-key";
import { unpackLabel } from "@/lib/auth/rules";
import { kstClock, kstDate } from "@/lib/kst";
import { bossLines, untilReset, type SchedulerBoss } from "@/lib/revenue/calc";
import { MAX_PICKED } from "@/lib/revenue/data";
import { FAST, REFUSED_RETRIES, SLOW, listedOf, once, pacerPool, refusedWait, type Listed, type RawCharacterList } from "@/lib/nexon/open-api";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { accountHomework, charHomework, isAccountWide, leftChips, mergeShared, summarize, untilDailyReset, type AccountHomework, type CharHomework, type HomeworkState } from "./model";
import { PICK_COOKIE, cleanPick } from "./pick";
import { applyPicks, splitPick, type Picks } from "./picks";
import { cleanEdits, keptState, taskList, withEdits, type TaskList } from "./task-list";
import { dailyBehind, fillThin, latestFull, needsFill, schedulerAsk, type Registrations } from "./thin";

/** Without a pick of the member's own: the highest characters of each account (one call each). */
const PER_ACCOUNT = 12;
/** How long a character's scheduler is kept. */
const KEEP_MS = 5 * 60_000;
/**
 * How long an account's character list is kept. It rarely changes, and every scheduler call waits for it: asked
 * for again each time the schedulers ran out, it put one answer's time before all of them.
 */
const LIST_KEEP_MS = 60 * 60_000;
/** How long a character's latest full answer is kept (it is looked for again each day: see fullOf). */
const FULL_KEEP_MS = 6 * 60 * 60_000;

/** locked = the kept key does not open (another secret, or the row was changed). */
export type AccountProblem = KeyProblem | "locked";
// A character as NEXON lists it: the type lives with listedOf (lib/nexon/open-api.ts), re-exported for the pages here.
export type { Listed };
export type CharView = Listed & { hw: CharHomework; /** Weekly boss clears and their limit, as the game counts them. */ clears: number; limit: number };
export type AccountView = {
  id: number;
  /** The account's main character when it was connected ("" = an account without characters). */
  name: string;
  problem?: AccountProblem;
  /** The characters on show: the member's pick, or the highest ones that have homework. */
  chars: CharView[];
  shared: AccountHomework;
  /** How many of the characters asked did not answer. */
  failed: number;
  /** When the oldest answer shown was asked for (ms); 0 = nothing was. */
  at: number;
  /** Some answer had no daily homework yet where its character has some (dailyBehind): NEXON had not caught up. */
  behind: boolean;
};

export const homeworkTag = (memberId: string) => `homework:${memberId}`;

/** The pick a browser still holds in a cookie: how it was kept until it went to the member's account (2026-12). */
const cookiePick = async () => cleanPick((await cookies()).get(PICK_COOKIE)?.value, MAX_PICKED);

/**
 * The characters the member picked, kept with the account (migration 018; no policy, so the service role key reads
 * it and the query names the member): [] = the automatic choice, undefined = it could not be read.
 * `settled` false = the account holds nothing yet. What stands then is the pick an older visit may have left in
 * this browser's cookie, and only the homework page gets that cookie: another page cannot tell what the homework
 * page shows until the first visit there has settled it (settlePick).
 */
export async function readPick(memberId: string): Promise<{ picked: string[]; settled: boolean; tasks: Tasks } | undefined> {
  const found = await supabaseAdmin().from("homework_settings").select("picked, tasks").eq("user_id", memberId).maybeSingle();
  if (found.error) return undefined;
  return found.data ? { picked: cleanPick(found.data.picked, MAX_PICKED), settled: true, tasks: tasksOf(found.data.tasks) } : { picked: await cookiePick(), settled: false, tasks: {} };
}

/**
 * The homework the member picked on top of the in-game scheduler (migration 021, lib/homework/picks.ts): picks by
 * character id, and an account's own homework (Monster Park, epic dungeons …) under "a:" + the account's NEXON
 * id hash, since one clear counts for the whole account. Only what differs from the game is kept.
 */
export type Tasks = Record<string, Picks>;
const tasksOf = (raw: unknown): Tasks => (raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Tasks) : {});
const accountBucket = (account: Opened) => `a:${account.ouid}`;
/** The member's picks alone (boss revenue). A failed read is none: the page then counts what the game has. */
export async function readTasks(memberId: string): Promise<Tasks> {
  const found = await supabaseAdmin().from("homework_settings").select("tasks").eq("user_id", memberId).maybeSingle();
  return found.error ? {} : tasksOf(found.data?.tasks);
}
/** What one character counts: its account's picks and its own. */
export const picksFor = (tasks: Tasks, account: Opened, ocid: string): Picks => ({ ...tasks[accountBucket(account)], ...tasks[ocid] });

/** Keeps the member's pick ([] = back to the automatic choice). false = it could not be kept. */
export async function savePick(memberId: string, picked: string[]): Promise<boolean> {
  const kept = await supabaseAdmin().from("homework_settings").upsert({ user_id: memberId, picked, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  return !kept.error;
}

/**
 * The first visit to the homework page settles the member's pick: the one of this browser's cookie goes to the
 * account (none = the automatic choice), unless the account already holds one, which then stands. Only the
 * characters on the member's own lists go: the cookie may be another member's who used this browser.
 * true = the account holds a pick now and the cookie can go; false = not this time (a list or the database did
 * not answer).
 */
export async function settlePick(memberId: string): Promise<boolean> {
  const opened = await openAccounts(memberId);
  if (!opened) return false;
  const lists = await listsOf(memberId, opened);
  if (lists.some((l) => l.problem)) return false;
  const owned = ownedOf(lists);
  const picked = (await cookiePick()).filter((o) => owned.has(o));
  const made = await supabaseAdmin().from("homework_settings").upsert({ user_id: memberId, picked }, { onConflict: "user_id", ignoreDuplicates: true });
  return !made.error;
}

/** One line of request starts per connected account (and key version), shared by every request this instance serves. */
const lineOf = pacerPool(FAST, 10 * 60_000);
/** The lines whose key refused the fast pace. Kept apart from the pool: an idle line is dropped, what was learnt is not. */
const slowLines = new Set<string>();
/** The line of one connected account (and key version), at the pace its key takes. */
function lineFor(id: string) {
  const line = lineOf(id);
  if (slowLines.has(id)) line.limitTo(SLOW);
  return {
    turn: line.turn,
    /** NEXON said "too many": the development-stage pace from here on, after the limit's second has passed. */
    refused(waitMs: number) {
      slowLines.add(id);
      line.limitTo(SLOW);
      line.backOff(waitMs);
    },
  };
}
/** Reads that are under way, so the same character asked for by two requests at once is one call. */
const reading = new Map<string, Promise<unknown>>();

/** `ask` for one key, its request starts kept to the limit (lib/nexon/open-api.ts), a refusal for pace tried again. */
function paced(key: string, line: ReturnType<typeof lineFor>) {
  return async function get<T>(path: string, params?: Record<string, string>) {
    for (let attempt = 0; ; attempt++) {
      await line.turn();
      const answer = await ask<T>(path, key, params);
      if ("problem" in answer && answer.problem === "quota" && attempt < REFUSED_RETRIES) {
        // The per-second limit clears in a second (the member may have another screen calling with this key).
        line.refused(refusedWait(attempt));
        continue;
      }
      return answer;
    }
  };
}
export type Get = ReturnType<typeof paced>;

export class Refused extends Error {
  readonly problem: KeyProblem;
  /** NEXON's own code, when it gave one. */
  readonly code: string;
  constructor(problem: KeyProblem, code = "") {
    super(problem);
    this.problem = problem;
    this.code = code;
  }
}
const problemOf = (e: unknown): KeyProblem => (e instanceof Refused ? e.problem : "failed");

/** A connected account as the pages name it ("m12"): never the shape of a key kept in a browser (hex). */
export const accountTag = (id: number) => `m${id}`;
/** "m12" → 12; null for anything else. */
export const tagRow = (tag: unknown): number | null => (typeof tag === "string" && /^m\d{1,12}$/.test(tag) ? Number(tag.slice(1)) : null);

/** One of the member's connected accounts, its key opened (null = it does not open). */
export type Opened = { id: number; name: string; stamp: string; /** The NEXON account's id hash: stays when the key is registered again. */ ouid: string; get: Get | null };

/** Rows are read with the service role key (members cannot read the sealed key), so the query names the member. */
export async function openAccounts(memberId: string): Promise<Opened[] | null> {
  const rows = await supabaseAdmin().from("nexon_accounts").select("id, label, key_cipher, updated_at, ouid_hash").eq("user_id", memberId).order("created_at");
  if (rows.error) return null;
  return rows.data.map((row) => {
    let get: Get | null = null;
    try {
      get = paced(openMemberKey(row.key_cipher, memberId), lineFor(`${memberId}|${row.id}|${row.updated_at}`));
    } catch {
      // Sealed with another secret, or changed: shown as a problem of this account.
    }
    return { id: row.id as number, name: unpackLabel(row.label).name, stamp: String(row.updated_at), ouid: String(row.ouid_hash), get };
  });
}

/**
 * What NEXON said, kept for `keepMs` under the member's tag (새로 고침 drops it all). The key is never part of
 * what is kept. A new window every `keepMs`: a stale answer is never served while a new one is fetched behind it.
 * A refusal is thrown, so it is not kept and the next visit asks again.
 */
export function kept<T>(memberId: string, account: Opened, what: string, read: () => Promise<T>, keepMs = KEEP_MS): Promise<T> {
  const window = Math.floor(Date.now() / keepMs);
  // "2": what is kept per character grew (the boss lines), and an answer kept by an older build must not be read.
  const parts = ["homework", "2", memberId, String(account.id), account.stamp, what, String(window)];
  return once(reading, parts.join("|"), () => unstable_cache(read, parts, { revalidate: keepMs / 1000, tags: [homeworkTag(memberId)] })());
}

/** Every character of the account, highest first (as of the last hour: a level on show comes from the scheduler's answer). */
function listOf(memberId: string, account: Opened, get: Get): Promise<Listed[]> {
  return kept(memberId, account, "list", readList, LIST_KEEP_MS);
  async function readList() {
    const list = await get<RawCharacterList>("character/list");
    if ("problem" in list) throw new Refused(list.problem);
    return listedOf(list.body);
  }
}

/**
 * One character's scheduler as it is kept: the answer with a thin day filled in, without what no page reads. The
 * member's picks go on top of it when it is read (viewOf), so a saved pick needs no call to NEXON.
 */
export type Answer = { at: number; /** NEXON had not filled the day's daily list yet (dailyBehind). */ behind: boolean; state: HomeworkState };
/** What the pages read of an answer, the member's picks counted as if they were on the in-game scheduler. */
export type View = { /** As the scheduler says it now; 0 = it does not. */ level: number; hw: CharHomework; shared: AccountHomework; clears: number; limit: number; /** The boss lines boss revenue reads (lib/revenue/server.ts): one answer serves both pages. */ boss: SchedulerBoss[] };
export function viewOf(answer: Answer, picks: Picks): View {
  const state = applyPicks(answer.state, picks);
  return { level: state.character_level ?? 0, hw: charHomework(state), shared: accountHomework([state]), clears: state.weekly_boss_clear_count ?? 0, limit: state.weekly_boss_clear_limit_count ?? 0, boss: bossLines(state) };
}

/**
 * The registrations a thin answer lacks (lib/homework/thin.ts), from the character's latest full day: looked for once
 * a day — past days do not change. A search that failed (latestFull says which refusals it skips) throws, and a throw
 * is not kept: the next request looks again.
 */
function fullOf(memberId: string, account: Opened, get: Get, ocid: string): Promise<Registrations | null> {
  const now = Date.now();
  return kept(
    memberId,
    account,
    // "2": the kept registrations carry the weekly boss limit too (the first ones of 2026-11-26 did not).
    `full2|${kstDate(now)}|${ocid}`,
    () =>
      latestFull(now, async (date) => {
        const answer = await get<HomeworkState>(...schedulerAsk(ocid, date));
        return "problem" in answer ? { kind: answer.problem } : answer;
      }),
    FULL_KEEP_MS
  );
}

/** One character's scheduler, a thin day filled in (Answer). */
export function answerOf(memberId: string, account: Opened, get: Get, ocid: string): Promise<Answer> {
  // "s3": what is kept became the answer itself (the picks go on top when it is read); an older build kept its view.
  return kept(memberId, account, `s3|${ocid}`, async () => {
    const answer = await get<HomeworkState>(...schedulerAsk(ocid));
    if ("problem" in answer) throw new Refused(answer.problem);
    // Not logged in since the reset, or NEXON not caught up with it: the registrations come from the latest full day
    // (a failed search shows it as it came).
    const full = needsFill(answer.body) ? await fullOf(memberId, account, get, ocid).catch(() => null) : null;
    return { at: Date.now(), behind: dailyBehind(answer.body, full), state: keptState(fillThin(answer.body, full)) };
  });
}

type Lists = { account: Opened; list: Listed[]; problem?: AccountProblem }[];

export async function listsOf(memberId: string, accounts: Opened[]): Promise<Lists> {
  return Promise.all(
    accounts.map(async (account) => {
      if (!account.get) return { account, list: [], problem: "locked" as const };
      try {
        return { account, list: await listOf(memberId, account, account.get) };
      } catch (e) {
        return { account, list: [], problem: problemOf(e) };
      }
    })
  );
}

/** Every character id on the member's own lists: a pick (or a cookie) may only name these. */
const ownedOf = (lists: Lists) => new Set(lists.flatMap((l) => l.list.map((c) => c.ocid)));

/** The pick as it applies to these accounts: the picked characters that are really theirs, or null when none is. */
function appliedPick(lists: Lists, picked: string[]): Set<string> | null {
  const owned = ownedOf(lists);
  const mine = picked.filter((o) => owned.has(o));
  return mine.length ? new Set(mine) : null;
}

/** The member's accounts with their characters, and the member's pick as it applies to them. null = the accounts or the pick could not be read. */
async function memberLists(memberId: string): Promise<{ lists: Lists; pick: Set<string> | null; settled: boolean; tasks: Tasks } | null> {
  const [opened, kept] = await Promise.all([openAccounts(memberId), readPick(memberId)]);
  if (!opened || !kept) return null;
  const lists = await listsOf(memberId, opened);
  return { lists, pick: appliedPick(lists, kept.picked), settled: kept.settled, tasks: kept.tasks };
}

/** The characters of an account that are on show: the picked ones, or its highest. */
const onShow = (list: Listed[], pick: Set<string> | null) => (pick ? list.filter((c) => pick.has(c.ocid)) : list.slice(0, PER_ACCOUNT));

/**
 * The homework of every NEXON account connected to the member: of the characters the member chose (readPick), or
 * without a pick the highest of each account that have any homework. `picking` tells whether the member's own pick
 * is what is shown.
 */
async function memberHomework(memberId: string): Promise<{ accounts: AccountView[]; picking: boolean; settled: boolean } | null> {
  const found = await memberLists(memberId);
  if (!found) return null;
  const { lists, pick, settled, tasks } = found;
  const accounts = await Promise.all(
    lists.map(async ({ account, list, problem }): Promise<AccountView> => {
      const base = { id: account.id, name: account.name };
      const get = account.get;
      if (problem || !get) return { ...base, problem: problem ?? "locked", chars: [], shared: mergeShared([]), failed: 0, at: 0, behind: false };
      const asked = onShow(list, pick);
      const answers = await Promise.all(asked.map((c) => answerOf(memberId, account, get, c.ocid).then((a) => ({ ...viewOf(a, picksFor(tasks, account, c.ocid)), at: a.at, behind: a.behind }), problemOf)));
      const good = answers.filter((a) => typeof a !== "string");
      // Nobody answered: the reason is the account's (maintenance, the day's call limit), not a character's.
      if (asked.length > 0 && good.length === 0) return { ...base, problem: answers[0] as KeyProblem, chars: [], shared: mergeShared([]), failed: 0, at: 0, behind: false };
      const chars: CharView[] = [];
      asked.forEach((c, i) => {
        const a = answers[i];
        if (typeof a === "string") return;
        // The member's own pick is shown whatever it holds; the automatic one only where there is homework.
        if (!pick && a.hw.today.total + a.hw.week.total + a.hw.bosses.total + a.hw.monthly.total === 0) return;
        chars.push({ ...c, level: a.level || c.level, hw: a.hw, clears: a.clears, limit: a.limit });
      });
      return { ...base, chars, shared: mergeShared(good.map((a) => a.shared)), failed: answers.length - good.length, at: good.length ? Math.min(...good.map((a) => a.at)) : 0, behind: good.some((a) => a.behind) };
    })
  );
  return { accounts, picking: !!pick, settled };
}

export type PickData = {
  accounts: { id: number; name: string; chars: Listed[] }[];
  /** How many accounts did not give their characters. Saving a pick then would drop what was picked of them. */
  missing: number;
  /** The characters on show now: the member's pick, or the automatic one. */
  picked: string[];
  /** `picked` is the member's own pick (read now, not what the page showed). */
  picking: boolean;
  max: number;
  /** The characters boss revenue follows, as kept with the member's account (absent or null = none kept there). */
  revenue?: string[] | null;
};

/** Every character the member could pick, for the picker (the lists are the kept ones: no call when the page just showed). */
export async function memberCharacters(memberId: string): Promise<PickData | null> {
  const found = await memberLists(memberId);
  if (!found) return null;
  const { lists, pick } = found;
  return {
    accounts: lists.map(({ account, list }) => ({ id: account.id, name: account.name, chars: list })),
    missing: lists.filter((l) => l.problem).length,
    picking: !!pick,
    picked: lists.flatMap(({ list }) => onShow(list, pick).map((c) => c.ocid)),
    max: MAX_PICKED,
  };
}

export type Card = CharView & { accountId: number; chips: string[] };
/** The four numbers at the top of the page, or of one account's tab. */
export type Sum = ReturnType<typeof summarize>;
/** An account as the screen draws it: its characters are in `cards`, its own four numbers in `sum`. */
export type AccountBoard = Omit<AccountView, "chars" | "at" | "behind"> & { sum: Sum; /** Homework left: the account's own and its characters'. */ left: number };
/** Everything the screen draws, worked out here so the browser gets values, not the rules (nor the price tables they import). */
export type BoardData = {
  accounts: AccountBoard[];
  /** Characters of every account: account by account, most left first within each. */
  cards: Card[];
  /** The member's own pick is on show (otherwise the automatic one). */
  picking: boolean;
  sum: Sum;
  daily: { hours: number; minutes: number };
  weekly: { days: number; hours: number };
  /** "15:34" (KST): when the oldest answer on the screen was asked for; "" when there is none. */
  time: string;
  /** NEXON had not caught up with the reset yet for some account (AccountView.behind). */
  behind: boolean;
};

export function boardData(accounts: AccountView[], picking: boolean, now: number): BoardData {
  // Account by account (the page shows a tab per account), most left first within each.
  const cards: Card[] = accounts.flatMap((a) => a.chars.map((c) => ({ ...c, accountId: a.id, chips: leftChips(c.hw) })).sort((x, y) => y.hw.left - x.hw.left || y.level - x.level));
  const asked = accounts.filter((a) => a.at > 0).map((a) => a.at);
  const oldest = asked.length ? kstClock(Math.min(...asked)) : "";
  return {
    // The characters go once, as cards; each account carries the numbers of its own tab instead.
    accounts: accounts.map((a) => {
      const sum = summarize(a.chars.map((c) => c.hw), [a.shared]);
      return { id: a.id, name: a.name, problem: a.problem, shared: a.shared, failed: a.failed, sum, left: sum.today.left + sum.week.left + sum.bosses.left + sum.monthly.left };
    }),
    cards,
    picking,
    sum: summarize(cards.map((c) => c.hw), accounts.map((a) => a.shared)),
    daily: untilDailyReset(now),
    weekly: untilReset(now),
    time: oldest,
    behind: accounts.some((a) => a.behind),
  };
}

/** The board of a member; `settled` false = the pick is not kept with the account yet (readPick). */
type MemberBoard = BoardData & { settled: boolean };

/** `memberHomework` as the screen draws it, at this moment. null = the member's accounts could not be read. */
export async function memberBoard(memberId: string): Promise<MemberBoard | null> {
  const found = await memberHomework(memberId);
  return found && { ...boardData(found.accounts, found.picking, Date.now()), settled: found.settled };
}

/**
 * One of the member's own characters: the account that has it and its (kept) answer. null = not theirs, or the lists
 * or the answer could not be read.
 */
async function ownAnswer(memberId: string, ocid: string) {
  const found = await memberLists(memberId);
  const account = found?.lists.find((l) => l.list.some((c) => c.ocid === ocid))?.account;
  if (!found || !account?.get) return null;
  const answer = await answerOf(memberId, account, account.get, ocid).catch(() => null);
  return answer && { found, account, answer };
}

/** The "숙제 고르기" editor of one character: its rows (lib/homework/task-list.ts) and what the member picked. The answer is the kept one. */
export type TaskEditor = { list: TaskList; picks: Picks };
export async function memberTaskList(memberId: string, ocid: string): Promise<TaskEditor | null> {
  const own = await ownAnswer(memberId, ocid);
  if (!own) return null;
  const picks = picksFor(own.found.tasks, own.account, ocid);
  return { list: taskList(own.answer.state, picks), picks };
}

/**
 * Keeps what the member changed for one character: the editor sends the rows it changed (cleanEdits), laid row by row
 * over the character's picks and its account's as they are when the save lands (withEdits). Picks of characters and
 * accounts no longer on the member's lists are dropped on the way, when every list was read (an account that did not
 * answer keeps its picks). false = not kept.
 */
export async function saveMemberTasks(memberId: string, ocid: string, sent: unknown): Promise<boolean> {
  const own = await ownAnswer(memberId, ocid);
  if (!own) return false;
  const list = taskList(own.answer.state, picksFor(own.found.tasks, own.account, ocid));
  const mine: Picks = {};
  const shared: Picks = {};
  for (const [key, value] of Object.entries(cleanEdits(sent, list))) {
    const p = splitPick(key);
    (p && (p.kind === "daily" || p.kind === "weekly") && isAccountWide(p.name) ? shared : mine)[key] = value;
  }
  const owners = new Set(own.found.lists.flatMap((l) => [accountBucket(l.account), ...l.list.map((c) => c.ocid)]));
  const whole = !own.found.lists.some((l) => l.problem);
  return updateTasks(memberId, (now) => {
    const tasks: Tasks = Object.fromEntries(Object.entries(now).filter(([owner]) => !whole || owners.has(owner)));
    for (const [owner, edits] of [[ocid, mine], [accountBucket(own.account), shared]] as const) {
      const picks = withEdits(tasks[owner], edits, list);
      if (Object.keys(picks).length) tasks[owner] = picks;
      else delete tasks[owner];
    }
    return tasks;
  });
}

/**
 * Rewrites the member's picks with `change`, read fresh each time and written only if the row is still as it was read
 * (`updated_at`): two saves at once (two tabs, two characters) each keep what the other wrote. false = not kept.
 */
async function updateTasks(memberId: string, change: (tasks: Tasks) => Tasks): Promise<boolean> {
  const table = () => supabaseAdmin().from("homework_settings");
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await table().select("tasks, updated_at").eq("user_id", memberId).maybeSingle();
    if (row.error) return false;
    const next = { tasks: change(tasksOf(row.data?.tasks)), updated_at: new Date().toISOString() };
    if (!row.data) {
      // No row yet (the homework page makes it on the first visit): a row made meanwhile refuses this, and the loop reads it.
      if (!(await table().insert({ user_id: memberId, ...next })).error) return true;
      continue;
    }
    const kept = await table().update(next).eq("user_id", memberId).eq("updated_at", row.data.updated_at).select("user_id");
    if (kept.error) return false;
    if (kept.data.length) return true;
  }
  return false;
}
