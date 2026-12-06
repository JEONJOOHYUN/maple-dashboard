// What the 잠재능력 views show: rolls grouped into pieces (one physical item's main or additional potential),
// each with the meso spent and what the same result costs on average.
//
// Expected cost of a piece = for every grade it went up: average rolls to go up × the price at that grade,
// plus, at the grade it ended on: average rolls to get the option it ended with (or better) × the price.
// Profit = expected − spent. A cube's cost is the fee it takes on use (rollMeso), a reset's its price.
import { costShare, shareWhenRead, type CostPart } from "../ev/luck.ts";
import type { Grade, StatConv } from "../ev/potential.ts";
import { kstDate } from "../kst.ts";
import { goalChance, goalExact, goalOf, gradeBefore, potKey, rollMeso, rollsToUp, statRules, upChance, type CubePrices, type Goal, type Pieces, type PotRow, type StatRule } from "./potential.ts";

export type PotEntry = { row: PotRow; piece: number; taken: boolean; cost: number };
export const potEntryKey = (e: Pick<PotEntry, "row" | "piece">) => `${potKey(e.row)}\u0000${e.piece}`;

/**
 * `insights` = character → 통찰력 level (decides whether a cube on an item up to Lv.120 took a fee),
 * `prices` = meso for one prime cube when the user set it (else our default).
 */
export function potEntries(rows: PotRow[], pieces: Pieces, insights: Record<string, number> = {}, prices: CubePrices = {}): PotEntry[] {
  return rows.map((row) => ({
    row,
    piece: pieces.piece.get(row.id) ?? 1,
    taken: pieces.taken.has(row.id),
    cost: rollMeso(row, Object.hasOwn(insights, row.who) ? insights[row.who] : undefined, prices),
  }));
}

type Phase = {
  grade: Grade;
  rolls: number;
  meso: number;
  /** The phase ended with the grade going up. */
  up: boolean;
  /** Average rolls for what happened in this phase (grade-up, or the final option); null when it cannot be told. */
  expected: number | null;
};

export type PieceStat = {
  key: string;
  item: string;
  who: string;
  add: boolean;
  /** Soul potential: `level` is then the soul's amplification stage. */
  soul: boolean;
  part: string;
  level: number;
  /** Piece number, and how many pieces of this name (and potential kind) the character rolled in the period. */
  n: number;
  of: number;
  rolls: number;
  /** Rolls paid with meso. */
  resets: number;
  ups: number;
  spent: number;
  /** Average meso for the same result; null when no phase could be priced. */
  expected: number | null;
  delta: number | null;
  /** 상위 % of the meso spent: the share of people who reach the same grades and option for at most as much. */
  share: number | null;
  from: Grade | null;
  grade: Grade | null;
  /** The option it ended with, the goal read from it and the average rolls that goal takes at this grade. */
  option: string[];
  goal: Goal | null;
  goalRolls: number | null;
  /** The one line total the average is measured on (e.g. "INT 26%"). */
  goalBy: string;
  /** Average meso for that option at the grade it ended on (null when the rolls cost nothing). */
  goalMeso: number | null;
  /**
   * The item kept the option it already had: what that option (or better) takes on average, for reading only.
   * It was not won by these rolls, so it is in no bar; the rolls count as spent with nothing gained (below).
   * "" · null when it cannot be told.
   */
  keptBy: string;
  keptRolls: number | null;
  keptMeso: number | null;
  phases: Phase[];
  first: number;
  last: number;
  types: string[];
};

export type PotStats = {
  rolls: number;
  resets: number;
  cubes: number;
  ups: number;
  spent: number;
  /** Sum of the pieces that could be priced. */
  delta: number;
  priced: number;
  pieces: PieceStat[];
  /** Meso spent per KST day. */
  days: Map<string, { date: string; rolls: number; spent: number }>;
  characters: string[];
};

/**
 * The option a piece was left with. The history shows what a roll started from and what it produced, not what the
 * player then chose, so for the last batch it is assumed they took the best of what was on the table
 * (the old option or one of the batch's results; "best" = the rarest goal).
 * An option that was on the item before these rolls and that none of them produced was not won by them, so it has no
 * chance to compare with: the rolls were spent and the item is as it was (user, 2026-11-12). What such an option
 * takes on average is still handed back (`kept`), to be shown next to it.
 */
function finalOption(list: PotEntry[], conv: StatConv, rules: StatRule[]): { option: string[]; goal: Goal | null; chance: number | null; by: string; kept: { p: number; by: string } | null; keptOld: boolean } {
  const last = list[list.length - 1].row;
  const grade = last.grade;
  const candidates = [last.before, ...list.filter((e) => e.row.t === last.t).map((e) => e.row.after)];
  let best = { option: last.before, goal: null as Goal | null, chance: null as number | null, exact: null as number | null, by: "" };
  let first = true;
  // Each option in every way the item can be read (a Xenon's thief piece: as a thief's and as a Xenon's).
  for (const [option, rule] of candidates.flatMap((option) => rules.map((rule) => [option, rule] as const))) {
    const goal = goalOf(option, last.add, rule);
    const hit = goal && grade ? goalChance(last, grade, goal, conv) : null;
    const chance = hit?.p ?? null;
    const exact = goal && grade && chance !== null ? goalExact(last, grade, goal) : null;
    // Two options of the same class (both "three useful lines") have the same chance: the one whose own numbers are
    // harder to roll is the better one. Without this a clearly better result lost the tie to the option the item
    // started with and was read as "kept the old option" (user, 2026-11-12: 데스티니 데스페라도).
    const tie = chance !== null && best.chance !== null && Math.abs(chance - best.chance) <= best.chance * 1e-9;
    const rarer = chance !== null && (best.chance === null || (tie ? exact !== null && best.exact !== null && exact < best.exact * (1 - 1e-9) : chance < best.chance));
    // Rarer is better; an option with no goal never beats one that has a goal.
    const better = first || (goal !== null && (best.goal === null || rarer));
    if (better) best = { option, goal, chance, exact, by: hit?.by ?? "" };
    first = false;
  }
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((line, i) => line === b[i]);
  const { option, goal, chance, by } = best;
  if (option === last.before && !list.some((e) => same(e.row.after, last.before))) return { option, goal, chance: null, by: "", kept: chance ? { p: chance, by } : null, keptOld: true };
  return { option, goal, chance, by, kept: null, keptOld: false };
}

/**
 * `entries` oldest first. `conv` = how much other lines are worth in main stat % (the calculator's setting).
 * `xenons` = the characters whose job is Xenon: their gear is read their way too (all stat %, with STR · DEX · LUK %
 * at a third each) next to the way of the job in its name, and the rarer reading counts (statRules).
 * `avengers` = the demon avengers: their weapons, secondaries and emblems count max HP % as the main stat, and all
 * stat % not at all.
 */
export function buildPotStats(entries: PotEntry[], conv: StatConv, xenons: ReadonlySet<string> = new Set(), avengers: ReadonlySet<string> = new Set()): PotStats {
  const groups = new Map<string, PotEntry[]>();
  const days = new Map<string, { date: string; rolls: number; spent: number }>();
  const characters = new Set<string>();
  // The totals of every roll, counted in the same pass.
  let allResets = 0;
  let allUps = 0;
  let allSpent = 0;
  for (const e of entries) {
    if (e.row.meso) allResets++;
    if (e.row.up) allUps++;
    allSpent += e.cost;
    const key = potEntryKey(e);
    let list = groups.get(key);
    if (!list) groups.set(key, (list = []));
    list.push(e);
    characters.add(e.row.who);
    const date = kstDate(e.row.t);
    let day = days.get(date);
    if (!day) days.set(date, (day = { date, rolls: 0, spent: 0 }));
    day.rolls++;
    day.spent += e.cost;
  }

  const pieces: PieceStat[] = [];
  for (const [key, list] of groups) {
    const head = list[0].row;
    const tail = list[list.length - 1].row;
    // Phases: rolls at one grade, closed by the roll that raised it.
    // Each roll has its own chance of going up (its cube, and exactly twice that in miracle time): `chance` adds
    // them up, `caps` = the guarantees met, `blind` = a roll whose cube cannot raise the grade at all.
    const phases: (Phase & { chance: number; caps: Set<number>; blind: boolean })[] = [];
    for (const e of list) {
      const grade = gradeBefore(e.row);
      if (!grade) continue;
      let phase = phases[phases.length - 1];
      if (!phase || phase.up || phase.grade !== grade) phases.push((phase = { grade, rolls: 0, meso: 0, up: false, expected: null, chance: 0, caps: new Set(), blind: false }));
      phase.rolls++;
      const up = upChance(e.row, grade);
      if (up) {
        phase.chance += up.p;
        phase.caps.add(up.cap);
      } else phase.blind = true;
      phase.meso += e.cost;
      if (e.row.up) phase.up = true;
    }
    const final = finalOption(list, conv, statRules(head, xenons.has(head.who), avengers.has(head.who)));
    const tailPhase = phases[phases.length - 1];
    // The stretch is judged at the average chance of its rolls (all in miracle time = exactly double). The guarantee
    // only counts when every roll shared it: rolls of different cubes do not fill one counter.
    const toUp = (phase: (typeof phases)[number]) => rollsToUp(phase.chance / phase.rolls, phase.caps.size === 1 ? [...phase.caps][0] : 0);
    let expected: number | null = null;
    // The stretches as the share sees them: the rolls each took, at the chance its average was worked out with.
    const parts: CostPart[] = [];
    let unpriced = false;
    for (const phase of phases) {
      if (phase.up) phase.expected = phase.blind ? null : toUp(phase);
      else if (phase === tailPhase) {
        phase.expected = final.chance ? 1 / final.chance : null;
        // Below legendary, an option is worth at most going up a grade (user 2026-12-05: a unique item's options are
        // lower than a legendary's, so is what it gained): the meso a rare unique option would take buys the grade
        // up, where even an ordinary legendary option is better. The grade-up is judged as the stretch's own rolls.
        if (phase.expected !== null && phase.chance > 0 && !phase.blind)
          phase.expected = Math.min(phase.expected, toUp(phase));
      }
      // Priced only where the rolls cost meso.
      if (phase.expected !== null && phase.meso > 0) expected = (expected ?? 0) + phase.expected * (phase.meso / phase.rolls);
      if (phase.meso > 0) {
        if (phase.expected === null) unpriced = true;
        else
          parts.push({
            p: phase.up ? phase.chance / phase.rolls : 1 / phase.expected,
            cap: phase.up && phase.caps.size === 1 ? [...phase.caps][0] : 0,
            cost: phase.meso / phase.rolls,
            n: phase.rolls,
          });
      }
    }
    // A last phase with nothing to show for it yet (no goal) still cost meso: it counts as spent with no worth.
    const spent = list.reduce((sum, e) => sum + e.cost, 0);
    // The old option was kept: people roll on because they do not like what they have, so meso that changed
    // nothing is a loss, not something to leave out of the profit (user, 2026-11-13). Worth 0 against what was spent.
    if (final.keptOld && spent > 0 && expected === null) expected = 0;
    const piece: PieceStat = {
      key,
      item: head.item,
      who: head.who,
      add: head.add,
      soul: head.soul === true,
      part: head.part,
      level: head.level,
      n: list[0].piece,
      of: 1,
      rolls: list.length,
      resets: list.filter((e) => e.row.meso).length,
      ups: list.filter((e) => e.row.up).length,
      spent,
      expected,
      delta: expected === null ? null : expected - spent,
      // A kept old option won nothing, so there is no result to rank (its profit is still the meso it lost).
      share: null,
      from: gradeBefore(head),
      grade: tail.grade,
      option: final.option,
      goal: final.goal,
      goalRolls: final.chance ? 1 / final.chance : null,
      goalBy: final.by,
      goalMeso: final.chance && tailPhase && !tailPhase.up && tailPhase.meso > 0 ? (tailPhase.meso / tailPhase.rolls) / final.chance : null,
      keptBy: final.kept?.by ?? "",
      keptRolls: final.kept ? 1 / final.kept.p : null,
      keptMeso: final.kept && tailPhase && !tailPhase.up && tailPhase.meso > 0 ? (tailPhase.meso / tailPhase.rolls) / final.kept.p : null,
      phases: phases.map((p) => ({ grade: p.grade, rolls: p.rolls, meso: p.meso, up: p.up, expected: p.expected })),
      first: head.t,
      last: tail.t,
      types: [...new Set(list.map((e) => e.row.type))],
    };
    if (!unpriced && parts.length) shareWhenRead(piece, `pot|${key}|${parts.map((x) => `${x.p},${x.cap},${x.cost},${x.n}`).join(";")}`, () => costShare(parts, key));
    pieces.push(piece);
  }
  // How many pieces the character has of one item name and potential kind.
  const count = new Map<string, number>();
  for (const p of pieces) count.set(potKey(p), Math.max(count.get(potKey(p)) ?? 0, p.n));
  for (const p of pieces) p.of = count.get(potKey(p)) ?? 1;

  const priced = pieces.filter((p) => p.delta !== null);
  return {
    rolls: entries.length,
    resets: allResets,
    cubes: entries.length - allResets,
    ups: allUps,
    spent: allSpent,
    delta: priced.reduce((sum, p) => sum + (p.delta ?? 0), 0),
    priced: priced.length,
    pieces,
    days,
    characters: [...characters].sort((a, b) => a.localeCompare(b, "ko")),
  };
}
