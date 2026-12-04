// Boss revenue arithmetic, kept apart from the screen so it can be tested.
import { evenMemberShare, memberShare } from "../boss-split/boss-split-math.ts";
import { weekId, weekStart } from "../enhance/kst.ts";
import { parseNum } from "../number-text.ts";
import { BOXES, CATEGORIES, CRYSTAL, DIFFICULTY, DROPS, ITEMS, MATERIALS, PER_BOX, dropCategory, isBox, maxParty, type BoxId, type Category, type Drop, type ItemId } from "./data.ts";

/** One row of the scheduler's `boss_contents`. */
export type SchedulerBoss = { content_name?: string; difficulty?: string; cycle?: string; list_order_no?: number; registration_flag?: string; complete_flag?: string };
export type SchedulerState = {
  boss_contents?: SchedulerBoss[];
  weekly_boss_clear_count?: number;
  weekly_boss_clear_limit_count?: number;
  /** A past scheduler read from the day before the one asked for (that one was not ready yet): that day. */
  asOf?: string;
};

/** A weekly (or monthly) boss of one character this week: cleared, or still on the in-game schedule. */
export type BossRow = { boss: string; diff: string; key: string; monthly: boolean; done: boolean };

export const bossKey = (boss: string, diff: string) => `${boss}|${diff}`;

/** Always the first line of a character's cleared bosses, whatever week it was cleared (user 2026-12-04). */
export const PINNED_DONE = bossKey("검은 마법사", "익스트림");

/**
 * Order of a character's cleared bosses: extreme Black Mage first, then this week's, then a monthly boss cleared in an
 * earlier week of the month (shown without money). Stable, so each group keeps the scheduler's own order.
 */
export const doneOrder = <T extends { key: string; earlier: boolean }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => Number(b.key === PINNED_DONE) - Number(a.key === PINNED_DONE) || Number(a.earlier) - Number(b.earlier));

/**
 * The bosses to show for one character: every cleared weekly / monthly boss, and every registered one not cleared yet.
 * Daily bosses are left out. The scheduler's own order (easy bosses first) is kept. A boss cleared at one difficulty
 * hides its other difficulties: a boss is cleared once a week (registered normal, cleared hard = hard only).
 * Worked out once per scheduler answer (every screen asks for the same one many times); do not change what it returns.
 */
export function bossRows(state: SchedulerState | null | undefined): BossRow[] {
  if (!state) return [];
  let rows = rowsOf.get(state);
  if (!rows) rowsOf.set(state, (rows = readRows(state)));
  return rows;
}
const rowsOf = new WeakMap<SchedulerState, BossRow[]>();
/**
 * The lines of `boss_contents` the screens read: weekly and monthly bosses, cleared or registered. The server sends a
 * member's scheduler down to these (a tenth of the answer); `bossRows` of them is the same as of the whole answer.
 */
export const bossLines = (state: SchedulerState): SchedulerBoss[] =>
  (state.boss_contents ?? [])
    .filter((b) => (b.cycle === "bossWeekly" || b.cycle === "bossMonthly") && b.content_name && b.difficulty)
    .filter((b) => b.complete_flag === "true" || b.registration_flag === "true");
function readRows(state: SchedulerState): BossRow[] {
  const rows = bossLines(state).sort((a, b) => (a.list_order_no ?? 0) - (b.list_order_no ?? 0));
  const cleared = new Set(rows.filter((b) => b.complete_flag === "true").map((b) => b.content_name));
  return rows.filter((b) => b.complete_flag === "true" || !cleared.has(b.content_name)).map((b) => {
    const boss = b.content_name as string;
    const diff = DIFFICULTY[b.difficulty as string] ?? (b.difficulty as string);
    return { boss, diff, key: bossKey(boss, diff), monthly: b.cycle === "bossMonthly", done: b.complete_flag === "true" };
  });
}

/**
 * Crystal sale price in meso, or null when no official price is known for that boss · difficulty. `table` = the
 * prices in force (lib/site-values/values.ts crystalTable); without it the code's own.
 */
export const crystalPrice = (key: string, table: Record<string, number> = CRYSTAL): number | null => table[key] ?? null;
/** One member's share of a crystal (meso, rounded down). */
export const share = (price: number, party: number): number => Math.floor(price / Math.max(1, party));

/** Party sizes the user set: per character · boss · difficulty, and the last one per character · boss. */
export type PartyStore = Record<string, number>;
const partyKey = (ocid: string, boss: string, diff?: string) => (diff ? `${ocid}|${boss}|${diff}` : `${ocid}|${boss}`);

/** The party size to use: the one set for this difficulty, else the last one set for the boss, else solo; never above the cap. */
export function partyFor(store: PartyStore, ocid: string, boss: string, diff: string): number {
  const n = store[partyKey(ocid, boss, diff)] ?? store[partyKey(ocid, boss)] ?? 1;
  return Math.min(maxParty(boss), Math.max(1, Math.round(n)));
}
export function withParty(store: PartyStore, ocid: string, boss: string, diff: string, n: number): PartyStore {
  return { ...store, [partyKey(ocid, boss, diff)]: n, [partyKey(ocid, boss)]: n };
}

/**
 * Prices in 만 메소 by item id: what the user changed, or (the screen) those laid over the default of every item
 * (lib/site-values/values.ts rewardPrices). An id that is not there falls back to the code's default.
 */
export type Prices = Partial<Record<ItemId, number>>;
export const priceOf = (id: ItemId, prices: Prices): number => (prices[id] ?? ITEMS[id].price) * 10_000;
/** The prices a visitor typed (억 메소, as text by item id) in 만 메소; an empty field is left out (= the default). */
export function typedPrices(text: Readonly<Record<string, string | undefined>>): Prices {
  const out: Prices = {};
  for (const [id, t] of Object.entries(text)) if (t && t.trim()) out[id as ItemId] = Math.round(parseNum(t) * 10_000);
  return out;
}

/**
 * What was checked this week: a box cell holds the item that came out, a single-item cell `true`. Beside a cell, who
 * shared that drop when it was not the whole party evenly (`splitKeys`): numbers.
 */
export type Marks = Record<string, string | true | number>;
export const markKey = (ocid: string, key: string, cat: Category) => `${ocid}|${key}|${cat}`;

/**
 * Who shared one drop (user 2026-12-02: one member sometimes takes it alone): how many, and this character's part in
 * percent among them (null = even). Kept with the week's checks, beside the cell's own mark.
 */
export type DropSplit = { n: number; cut: number | null };
export const splitKeys = (mark: string) => ({ n: `${mark}|n`, cut: `${mark}|%` });
/** The split kept for a cell: not set = the whole party evenly; never more people than the party. */
export function splitOf(marks: Marks, mark: string, party: number): DropSplit {
  const k = splitKeys(mark);
  const n = marks[k.n];
  const cut = marks[k.cut];
  return {
    n: typeof n === "number" && n >= 1 ? Math.min(party, Math.round(n)) : party,
    cut: typeof cut === "number" && cut >= 0 && cut <= 100 ? Math.round(cut) : null,
  };
}

/** What this character ends with from drops sold for `gross`, shared as `split` says (the split calculator's way). */
export const dropShare = (gross: number, split: DropSplit, feePercent: number): number =>
  split.cut === null ? evenMemberShare(gross, split.n, feePercent) : memberShare(gross, split.n, feePercent, split.cut);

export type Cell =
  | { cat: Category; kind: "none" }
  | { cat: Category; kind: "item"; id: ItemId; on: boolean; split: DropSplit }
  | { cat: Category; kind: "box"; id: BoxId; got: ItemId | null; split: DropSplit };

/** The six reward columns of one cleared boss, each drop with who shared it (`party` = the boss's party size). */
export function cellsOf(ocid: string, key: string, marks: Marks, party = 1): Cell[] {
  const drops: Drop[] = DROPS[key] ?? [];
  return CATEGORIES.map(({ cat }) => {
    const d = drops.find((x) => dropCategory(x) === cat);
    if (!d) return { cat, kind: "none" };
    const mark = markKey(ocid, key, cat);
    const m = marks[mark];
    const split = splitOf(marks, mark, party);
    if (isBox(d)) {
      const got = typeof m === "string" && (BOXES[d].opts as string[]).includes(m) ? (m as ItemId) : null;
      return { cat, kind: "box", id: d, got, split };
    }
    return { cat, kind: "item", id: d, on: m === true, split };
  });
}

/** The personal material of a boss in meso (a tenth of its box each), or 0. */
export function materialValue(key: string, prices: Prices): number {
  const m = MATERIALS[key];
  return m ? Math.floor((priceOf(m.box, prices) * m.count) / PER_BOX) : 0;
}

/** The sale price of what a cell holds (0 = nothing checked). */
/** The item a cell holds this week (a box's item, or the single item taken), or null. */
export const takenId = (c: Cell): ItemId | null => (c.kind === "item" ? (c.on ? c.id : null) : c.kind === "box" ? c.got : null);
export function cellPrice(c: Cell, prices: Prices): number {
  const id = takenId(c);
  return id ? priceOf(id, prices) : 0;
}

/**
 * Rewards of one cleared boss in meso, for one member: the checked drops shared the way the split calculator shares
 * them (`dropShare` — sold on the auction house, the fee paid again on handing each part over; one alone keeps the
 * sale after the fee). Drops shared the same way are added up first, as the calculator adds items, so an even party
 * split is the calculator's number to the meso. Plus the personal material in full (every member gets their own,
 * nothing to sell or hand over) when that is counted.
 */
export function rewardOf(cells: Cell[], key: string, prices: Prices, withMaterial: boolean, feePercent: number): number {
  const groups = new Map<string, { split: DropSplit; gross: number }>();
  for (const c of cells) {
    if (c.kind === "none") continue;
    const gross = cellPrice(c, prices);
    if (!gross) continue;
    const id = `${c.split.n}|${c.split.cut}`;
    const g = groups.get(id);
    if (g) g.gross += gross;
    else groups.set(id, { split: c.split, gross });
  }
  let mine = 0;
  for (const g of groups.values()) mine += dropShare(g.gross, g.split, feePercent);
  return mine + (withMaterial ? materialValue(key, prices) : 0);
}

/** What the money of a boss is worked out from: the member's settings and the prices in force. */
export type MoneyTerms = { party: PartyStore; marks: Marks; prices: Prices; crystals: Record<string, number>; withMaterial: boolean; fee: number };
/**
 * What one boss comes to for one character: its crystal shared by the party, the checked drops as this character's
 * part of them, the personal material. The boss revenue page and the dated boss records (lib/income/boss.ts) both
 * read these numbers, so a boss is the same amount wherever it shows.
 */
export function bossMoney(ocid: string, r: Pick<BossRow, "boss" | "diff" | "key">, t: MoneyTerms) {
  const price = crystalPrice(r.key, t.crystals);
  const party = partyFor(t.party, ocid, r.boss, r.diff);
  const cells = cellsOf(ocid, r.key, t.marks, party);
  return { price, party, cells, share: price ? share(price, party) : 0, drops: rewardOf(cells, r.key, t.prices, false, t.fee), material: t.withMaterial ? materialValue(r.key, t.prices) : 0 };
}

/** What one cell came to: the item taken, how many shared it, and this character's share of it. */
export function cellLoot(c: Cell, prices: Prices, feePercent: number): { id: ItemId; n: number; share: number } | null {
  const id = takenId(c);
  return id && c.kind !== "none" ? { id, n: c.split.n, share: dropShare(priceOf(id, prices), c.split, feePercent) } : null;
}

const DAY = 86_400_000;
const KST = 9 * 3_600_000;

/** The last day of this month (KST): a monthly boss can be cleared until then. */
export function monthEnd(now: number): { month: number; day: number } {
  const d = new Date(now + KST);
  return { month: d.getUTCMonth() + 1, day: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate() };
}
// The boss week (Thursday 00:00 KST) and its id ("YYYY-MM-DD" of its Thursday: checks of an older week are not
// shown) live with the dates, for the pages that need the week without the boss tables.
export { weekId, weekStart };
/** Time to the next reset, whole days and hours. */
export function untilReset(now: number): { days: number; hours: number } {
  const left = Math.max(0, weekStart(now) + 7 * DAY - now);
  return { days: Math.floor(left / DAY), hours: Math.floor((left % DAY) / 3_600_000) };
}

/** KST date of the last day of the previous boss week (Wednesday): its scheduler tells what was cleared before this week. */
export const lastWeekDate = (now: number): string => new Date(weekStart(now) - 1 + KST).toISOString().slice(0, 10);

/**
 * Whether a monthly boss cleared now was cleared this week. Its clear stays on the scheduler all month, so it would
 * otherwise count every week. True when the month began this week; otherwise it is this week's when last week's
 * scheduler (`prev`) does not have it cleared. null = not known yet (last week's scheduler not here, or that call failed).
 * A past date's scheduler is taken as that day's state (the guide does not say when in the day it is read).
 * Read from the day before (`asOf`, lastWeekOr): cleared then = earlier; not cleared then = not known yet (it may
 * have been cleared on last week's last day).
 */
export function monthlyThisWeek(boss: string, prev: SchedulerState | null | undefined, now: number): boolean | null {
  const month = new Date(now + KST).toISOString().slice(0, 7);
  if (lastWeekDate(now).slice(0, 7) !== month) return true;
  if (!prev) return null;
  // The day before was last month's last day (last week's last day is the 1st): its clears were last month's.
  if (prev.asOf && prev.asOf.slice(0, 7) !== month) return null;
  if (bossRows(prev).some((r) => r.monthly && r.done && r.boss === boss)) return false;
  return prev.asOf ? null : true;
}

/**
 * Last week's last day, or the day before it (marked `asOf`) while NEXON is still filling that day — the first hours
 * of Thursday (2026-11-26: "Please wait until the data is ready" at 00:20 ~ 00:40). Any other failure stays a failure.
 * Shared by the member's server and a browser key; `notReady` tells their own "not ready" refusal.
 */
export async function lastWeekOr<T extends SchedulerState>(date: string, read: (day: string) => Promise<T>, notReady: (e: unknown) => boolean): Promise<T> {
  try {
    return await read(date);
  } catch (e) {
    if (!notReady(e)) throw e;
    const before = new Date(Date.parse(date) - DAY).toISOString().slice(0, 10);
    return { ...(await read(before)), asOf: before };
  }
}
