// Star force expected cost (KMS, after the 2025-03 30-star revamp).
// Checked 2026-11-08 — success / destroy rates with star catch,
// cost formula, prevention (+200 % of the base cost, no discount) and the restore table. Nexon's probability
// guide has no star force page, so these are the community-documented values. Details: .agents/project-spec.md §4-8.
//
// Rules modelled here
// - A failed try keeps the star (no drops since the revamp). Destroy starts at 15.
// - Destroyed at 15~22: either restore to that star ("확정 복구", N spare items + meso) or go back to 12
//   with one spare item. Destroyed at 23 or more: restore is only sold up to 22, so with restore chosen at 22
//   the item comes back at 22 for the 22-star price; otherwise back to 12
//   (checked 2026-11-11).
// - Prevention ("파괴 방지") only for tries at 15, 16 and 17.
// - Events (2026-11-08): 30 % off try cost, destroy -30 % only up to the 21→22 try,
//   and Shining Star Force also -20 % on the restore price.

import { drawTries, drawnAt, drawnShare } from "./luck.ts";

/** Base success rate per current star (0~29), before star catch. */
const SUCCESS = [
  0.95, 0.9, 0.85, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45, 0.4, 0.35, 0.3, 0.3, 0.3, 0.15, 0.15, 0.15, 0.3,
  0.15, 0.15, 0.1, 0.1, 0.1, 0.07, 0.05, 0.03, 0.01,
];
/** Base destroy rate per current star, before star catch. */
const DESTROY = [
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.021, 0.021, 0.068, 0.068, 0.085, 0.105, 0.1275, 0.17, 0.18, 0.18, 0.18,
  0.186, 0.19, 0.194, 0.198,
];
/** Cost divisor for stars 10+ (cost = 1000 + L³·(S+1)^2.7 / divisor). Stars 0~9 use (S+1) / 36 instead. */
const DIVISOR: Record<number, number> = { 10: 571, 11: 314, 12: 214, 13: 157, 14: 107, 15: 200, 16: 200, 17: 150, 18: 70, 19: 45, 20: 200, 21: 125 };
/**
 * Restore ("확정 복구") price per star: spare items needed and meso ≈ k·L³.
 * k fitted from the price table (140 / 160 / 200 / 250 levels agree within ~1 %).
 */
const RESTORE: Record<number, { items: number; k: number }> = {
  15: { items: 1, k: 54.2 },
  16: { items: 1, k: 130.9 },
  17: { items: 1, k: 220.9 },
  18: { items: 1, k: 501.6 },
  19: { items: 2, k: 831.8 },
  20: { items: 2, k: 1468 },
  21: { items: 3, k: 1843.5 },
  22: { items: 4, k: 3024 },
};

/**
 * Restore meso (억) for stars 15~22 at the item levels that have a published price
 * (checked 2026-11-11).
 * Lv.130 · 135 items stop at 20 stars, so they only have 15~19. Other levels use the k·L³ fit above.
 */
const RESTORE_EOK: Record<number, number[]> = {
  130: [1.19, 2.87, 4.85, 11.03, 18.27],
  135: [1.33, 3.21, 5.42, 12.31, 20.43],
  140: [1.48, 3.58, 6.05, 13.74, 22.79, 40.15, 50.45, 82.9],
  145: [1.65, 3.98, 6.71, 15.28, 25.4, 44.5, 56.05, 92.25],
  150: [1.83, 4.41, 7.45, 16.89, 28.03, 49.44, 62.24, 101.79],
  160: [2.22, 5.35, 9.03, 20.5, 34.02, 59.93, 75.31, 123.74],
  200: [4.33, 10.44, 17.64, 40.05, 66.44, 117.06, 147.09, 241.68],
  250: [8.46, 20.39, 34.46, 78.21, 129.77, 228.63, 287.28, 472.04],
};

export const PROTECT_STARS = [15, 16, 17] as const;
export const RESTORE_STARS = [15, 16, 17, 18, 19, 20, 21, 22] as const;
export const FLOOR_STAR = 12;

export type StarEvent = "none" | "sale30" | "destroy30" | "shining";
export type MvpGrade = "none" | "silver" | "gold" | "diamond";
/** The grades as the pickers show them, in order (the calculator and the enhance record's basis). */
export const MVP_GRADES: { id: MvpGrade; label: string }[] = [
  { id: "none", label: "없음" },
  { id: "silver", label: "실버" },
  { id: "gold", label: "골드" },
  { id: "diamond", label: "다이아+" },
];

export const MVP_DISCOUNT: Record<MvpGrade, number> = { none: 0, silver: 0.03, gold: 0.05, diamond: 0.1 };
export const PC_DISCOUNT = 0.05;

export type StarOptions = {
  level: number;
  event: StarEvent;
  mvp: MvpGrade;
  pcRoom: boolean;
  starCatch: boolean;
  /** Item-specific cap when it is below the level rule (e.g. 데스티니 무기(2차) = 25). */
  maxStar?: number;
  /** Price of one spare item (메소). Added for every spare used after a destroy. */
  spareMeso: number;
  /** "auto" = pick the cheapest choice per star; otherwise the stars the user chose. */
  protect: "auto" | number[];
  restore: "auto" | number[];
};

export type StarStep = {
  star: number;
  success: number;
  destroy: number;
  tryCost: number;
  protect: boolean;
  restore: boolean;
  /** Expected meso, destroys and tries to go from `star` to `star + 1` (includes climbing back after a destroy). */
  meso: number;
  destroys: number;
  tries: number;
};

/** Highest star an item of this level can reach. */
export function maxStarFor(level: number): number {
  if (level < 95) return 5;
  if (level < 108) return 8;
  if (level < 118) return 10;
  if (level < 128) return 15;
  if (level < 138) return 20;
  return 30;
}

/** Base meso for one try at `star` (before discounts), rounded to the nearest 100 like the game. */
export function baseCost(level: number, star: number): number {
  const l3 = level ** 3;
  const raw = star < 10 ? 1000 + (l3 * (star + 1)) / 36 : 1000 + (l3 * (star + 1) ** 2.7) / (DIVISOR[star] ?? 200);
  return Math.round(raw / 100) * 100;
}

export function restorePrice(level: number, star: number): { items: number; meso: number } | null {
  const r = RESTORE[star];
  if (!r) return null;
  const eok = RESTORE_EOK[level]?.[star - 15];
  return { items: r.items, meso: eok ? eok * 1e8 : r.k * level ** 3 };
}

/** Success and destroy chance for one try (star catch and the event applied). */
export function rates(star: number, opt: Pick<StarOptions, "event" | "starCatch">): { success: number; destroy: number } {
  const p0 = SUCCESS[star];
  const d0 = DESTROY[star];
  const p = opt.starCatch ? Math.min(1, p0 * 1.05) : p0;
  // Star catch takes its extra success out of fail and destroy in proportion.
  let d = p >= 1 ? 0 : (d0 * (1 - p)) / (1 - p0);
  // The destroy cut only applies up to the 21→22 try ("21성 이하 파괴확률 30% 감소").
  if ((opt.event === "destroy30" || opt.event === "shining") && star <= 21) d *= 0.7;
  return { success: p, destroy: d };
}

function tryCost(star: number, opt: StarOptions): number {
  const base = baseCost(opt.level, star);
  // MVP and PC room only apply up to the 16→17 try; the 30 % sale multiplies on top.
  const flat = star < 17 ? MVP_DISCOUNT[opt.mvp] + (opt.pcRoom ? PC_DISCOUNT : 0) : 0;
  const sale = opt.event === "sale30" || opt.event === "shining" ? 0.7 : 1;
  return base * (1 - flat) * sale;
}

/**
 * Expected values for every step from 0 up to the item's max star.
 * Each step only depends on the steps below it, so choosing the cheapest option per star in order
 * gives the policy with the lowest expected meso overall.
 */
export function starSteps(opt: StarOptions): StarStep[] {
  const max = Math.min(maxStarFor(opt.level), opt.maxStar ?? 30);
  const steps: StarStep[] = [];
  const climb = (from: number, to: number, key: "meso" | "destroys" | "tries") => {
    let sum = 0;
    for (let k = from; k < to; k++) sum += steps[k][key];
    return sum;
  };

  for (let s = 0; s < max; s++) {
    const { success: p, destroy: d } = rates(s, opt);
    const cost = tryCost(s, opt);
    type Choice = { protect: boolean; restore: boolean; meso: number; destroys: number; tries: number };
    const choices: Choice[] = [];

    const canProtect = s >= 15 && s <= 17;
    const canRestore = d > 0 && s in RESTORE;
    const wantProtect = opt.protect === "auto" ? canProtect : canProtect && opt.protect.includes(s);
    const wantRestore = opt.restore === "auto" ? canRestore : canRestore && opt.restore.includes(s);

    if (d === 0) {
      choices.push({ protect: false, restore: false, meso: cost / p, destroys: 0, tries: 1 / p });
    } else {
      // Back to 12 with one spare.
      const back = { meso: climb(FLOOR_STAR, s, "meso"), destroys: climb(FLOOR_STAR, s, "destroys"), tries: climb(FLOOR_STAR, s, "tries") };
      const toFloor: Choice = {
        protect: false,
        restore: false,
        meso: (cost + d * (opt.spareMeso + back.meso)) / p,
        destroys: (d * (1 + back.destroys)) / p,
        tries: (1 + d * back.tries) / p,
      };
      // Shining Star Force also takes 20 % off the restore price.
      const restoreSale = opt.event === "shining" ? 0.8 : 1;
      // Above 22: comes back at 22 when restore is used there (the same trade-off as at 22, so the same choice).
      const r22 = s > 22 && steps[22]?.restore ? restorePrice(opt.level, 22) : null;
      if (r22) {
        choices.push({
          protect: false,
          restore: false,
          meso: (cost + d * (r22.meso * restoreSale + r22.items * opt.spareMeso + climb(22, s, "meso"))) / p,
          destroys: (d * (1 + climb(22, s, "destroys"))) / p,
          tries: (1 + d * climb(22, s, "tries")) / p,
        });
      } else if (opt.restore === "auto" || !wantRestore) choices.push(toFloor);
      if (wantRestore) {
        const r = restorePrice(opt.level, s)!;
        choices.push({
          protect: false,
          restore: true,
          meso: (cost + d * (r.meso * restoreSale + r.items * opt.spareMeso)) / p,
          destroys: d / p,
          tries: 1 / p,
        });
      }
      if (wantProtect) {
        // Prevention adds 200 % of the undiscounted base cost and removes the destroy chance.
        const guarded = cost + 2 * baseCost(opt.level, s);
        const protectedChoice = { protect: true, restore: false, meso: guarded / p, destroys: 0, tries: 1 / p };
        if (opt.protect === "auto") choices.push(protectedChoice);
        else choices.splice(0, choices.length, protectedChoice);
      }
    }
    const best = choices.reduce((a, b) => (b.meso < a.meso ? b : a));
    // A protected try cannot break (only a protection the star allows is ever chosen).
    steps.push({ star: s, success: p, destroy: best.protect ? 0 : d, tryCost: cost, ...best });
  }
  return steps;
}

/** Sum of expected meso / destroys / tries from star `from` to star `to`. */
export function starRange(steps: StarStep[], from: number, to: number) {
  let meso = 0;
  let destroys = 0;
  let tries = 0;
  for (let s = from; s < to && s < steps.length; s++) {
    meso += steps[s].meso;
    destroys += steps[s].destroys;
    tries += steps[s].tries;
  }
  return { meso, destroys, tries };
}

/** Where a destroy at star `s` lands and what it costs on top of the try (the choices `steps` made). */
function fallOf(steps: StarStep[], opt: Pick<StarOptions, "level" | "event" | "spareMeso">, s: number): { at: number; extra: number } {
  const st = steps[s];
  const sale = opt.event === "shining" ? 0.8 : 1;
  const r = st.restore ? restorePrice(opt.level, s) : s > 22 && steps[22]?.restore ? restorePrice(opt.level, 22) : null;
  if (r) return { at: st.restore ? s : 22, extra: r.meso * sale + r.items * opt.spareMeso };
  return { at: FLOOR_STAR, extra: opt.spareMeso };
}

/** Meso of one try at the star as `steps` plays it (prevention added where it is used). */
const playedCost = (steps: StarStep[], level: number, s: number) =>
  steps[s].protect ? steps[s].tryCost + 2 * baseCost(level, s) : steps[s].tryCost;

/**
 * A range worth drawing one by one: about 200 successes and destroys a draw at most (fails are drawn at once). Up to
 * about 25 stars; the dearest ranges (hundreds of thousands of destroys) are worked out on points instead.
 */
export const starDrawable = (steps: StarStep[], from: number, to: number) => {
  const r = starRange(steps, from, Math.min(to, steps.length));
  return r.destroys + (to - from) <= 200;
};

/** The meso of one range played out at random with the choices of `steps`: exact at one try, two tries, … */
export const starCostDraw = (steps: StarStep[], opt: Pick<StarOptions, "level" | "event" | "spareMeso">, from: number, to: number, rand: () => number) =>
  play(steps, opt, from, to, rand, Infinity).total;

/**
 * One range played out for at most `events` successes and destroys (fails are drawn at once): `done` = got there,
 * else `total` is what it had cost so far.
 */
function play(steps: StarStep[], opt: Pick<StarOptions, "level" | "event" | "spareMeso">, from: number, to: number, rand: () => number, events: number) {
  to = Math.min(to, steps.length);
  let s = from;
  let total = 0;
  for (let e = 0; s < to; e++) {
    if (e >= events) return { total, done: false };
    const { success: p, destroy: d } = steps[s];
    // The fails in a row before a success or a destroy: drawn at once.
    total += playedCost(steps, opt.level, s) * drawTries(p + d, 0, rand());
    if (rand() * (p + d) < p) s++;
    else {
      const f = fallOf(steps, opt, s);
      total += f.extra;
      s = f.at;
    }
  }
  return { total, done: true };
}

/**
 * The cheap end of a range too long to draw whole: `n` draws of at most 200 successes and destroys. Below `below` (the
 * least a draw had spent when it ran out) every draw that gets there is in `xs`, so the share is exact there: one try,
 * two tries … (Codex review: the points read 2.60% for the 7.35% of one 26 → 27 try).
 */
function starCheapEnd(steps: StarStep[], opt: Pick<StarOptions, "level" | "event" | "spareMeso">, from: number, to: number, rand: () => number, n = 4000) {
  const xs: number[] = [];
  let below = Infinity;
  for (let i = 0; i < n; i++) {
    const r = play(steps, opt, from, to, rand, 200);
    if (r.done) xs.push(r.total);
    else below = Math.min(below, r.total);
  }
  return { xs: Float64Array.from(xs).sort(), n, below };
}

/**
 * 상위 % ⇄ meso for one range: drawn whole where a draw stays short (up to about 27 stars), else the spread on points
 * with its cheap end drawn (exact at one try, two tries …, under the least a cut-off draw had spent).
 */
export function starFinder(steps: StarStep[], opt: Pick<StarOptions, "level" | "event" | "spareMeso">, from: number, to: number, rand: () => number) {
  const n = 4000;
  if (starDrawable(steps, from, to)) {
    const xs = Float64Array.from({ length: n }, () => starCostDraw(steps, opt, from, to, rand)).sort();
    return { atShare: (q: number) => drawnAt(xs, n, q), shareAt: (meso: number) => drawnShare(xs, n, meso) };
  }
  const dist = starCostDist(steps, opt, from, to);
  if (!dist) return null;
  const cheap = starCheapEnd(steps, opt, from, to, rand, n);
  // The share drawn under `below`: from there on the points take over, never under it.
  const edge = drawnShare(cheap.xs, n, cheap.below * (1 - 1e-12));
  return {
    atShare: (q: number) => (q <= edge ? drawnAt(cheap.xs, n, q) : Math.max(cheap.below, starCostAt(dist, q))),
    shareAt: (meso: number) => (meso < cheap.below ? drawnShare(cheap.xs, n, meso) : Math.max(edge, starShareAt(dist, meso))),
  };
}

/** Meso spread of one range: `cdf[k]` = the share that gets there for at most `at[k]` meso (`at` rising). */
export type StarCostDist = { at: Float64Array; cdf: Float64Array };

/**
 * How the meso from `from` to `to` spreads, following the choices `steps` made per star (prevention, restore, back
 * to 12 with a spare) — its average is `starRange(steps, from, to).meso`.
 *
 * Worked out on points of meso spaced by a fixed ratio (about 0.7 %), from the cheapest single try up to 40 × the
 * average: one try and a 29 → 30 average are a hundred billion times apart, so even steps either lose the cheap end
 * (Codex review: 25 → 26 read "상위 10% = 0") or never reach the tail. The chance of being at each star at each point,
 * point after point; a move (fail, success, destroy) lands between two points and is shared between them in
 * proportion, so the average stays exact. Moves that land back on their own point (cheap tries where the points are far
 * apart) are solved at once with one small matrix per point.
 */
export function starCostDist(steps: StarStep[], opt: Pick<StarOptions, "level" | "event" | "spareMeso">, from: number, to: number): StarCostDist | null {
  to = Math.min(to, steps.length);
  if (from >= to) return null;
  const fall = (s: number) => fallOf(steps, opt, s);
  let lo = from;
  for (let changed = true; changed; ) {
    changed = false;
    for (let s = lo; s < to; s++)
      if (steps[s].destroy > 0 && fall(s).at < lo) {
        lo = fall(s).at;
        changed = true;
      }
  }
  const mean = starRange(steps, from, to).meso;
  if (!(mean > 0)) return null;
  const n = to - lo;
  // Every move: chance, where it goes (n = got there) and what it costs.
  type Move = { p: number; to: number; cost: number };
  const moves: Move[][] = Array.from({ length: n }, (_, i) => {
    const st = steps[lo + i];
    const cost = playedCost(steps, opt.level, st.star);
    const out: Move[] = [
      { p: 1 - st.success - st.destroy, to: i, cost },
      { p: st.success, to: i + 1, cost },
    ];
    if (st.destroy > 0) {
      const f = fall(st.star);
      out.push({ p: st.destroy, to: f.at - lo, cost: cost + f.extra });
    }
    return out.filter((m) => m.p > 0 && m.cost > 0);
  });
  const cheapest = Math.min(...moves.flat().map((m) => m.cost));
  const POINTS = 4000;
  const x0 = cheapest * 0.999;
  const lr = Math.log((40 * mean) / x0) / POINTS;
  const at = Float64Array.from({ length: POINTS + 1 }, (_, k) => x0 * Math.exp(lr * k));
  const mass = new Float64Array((POINTS + 1) * n);
  const done = new Float64Array(POINTS + 1);
  /** Shares mass m arriving at meso w between the points around it. */
  const land = (w: number, j: number, m: number) => {
    let k = Math.floor(Math.log(w / x0) / lr);
    if (k >= POINTS) k = POINTS - 1;
    const f = k >= POINTS - 1 && w >= at[POINTS] ? 1 : (w - at[k]) / (at[k + 1] - at[k]);
    const target = j === n ? done : mass;
    const stride = j === n ? 1 : n;
    const off = j === n ? 0 : j;
    target[k * stride + off] += m * (1 - f);
    target[(k + 1) * stride + off] += m * f;
  };
  // From nothing spent: the first try of the start star.
  for (const mv of moves[from - lo]) land(mv.cost, mv.to, mv.p);
  const z = new Float64Array(n * n);
  const inv = new Float64Array(n * n);
  const visits = new Float64Array(n);
  for (let k = 0; k <= POINTS; k++) {
    const base = k * n;
    let any = false;
    for (let i = 0; i < n; i++) if (mass[base + i] > 0) any = true;
    if (!any) continue;
    const v = at[k];
    if (k === POINTS) {
      // Past the last point (beyond 40 × the average): counted as got there, at the end.
      for (let i = 0; i < n; i++) done[k] += mass[base + i];
      break;
    }
    // The moves that land back on this point (cheap ones, where points are far apart) stay: visits = mass × (I − Z)⁻¹.
    z.fill(0);
    let stays = false;
    for (let i = 0; i < n; i++)
      for (const mv of moves[i]) {
        const w = v + mv.cost;
        if (mv.to < n && w < at[k + 1]) {
          z[i * n + mv.to] += mv.p * (1 - (w - v) / (at[k + 1] - v));
          stays = true;
        }
      }
    if (stays) {
      invertStay(z, n, inv);
      visits.fill(0);
      for (let i = 0; i < n; i++) {
        const m = mass[base + i];
        if (m > 0) for (let j = 0; j < n; j++) visits[j] += m * inv[i * n + j];
      }
    } else for (let i = 0; i < n; i++) visits[i] = mass[base + i];
    for (let i = 0; i < n; i++) {
      const w0 = visits[i];
      if (!(w0 > 0)) continue;
      for (const mv of moves[i]) {
        const w = v + mv.cost;
        // The part that lands back here is in the visits already: only the rest moves on.
        if (mv.to < n && w < at[k + 1]) {
          const f = (w - v) / (at[k + 1] - v);
          mass[(k + 1) * n + mv.to] += w0 * mv.p * f;
        } else land(w, mv.to, w0 * mv.p);
      }
    }
  }
  const cdf = new Float64Array(POINTS + 1);
  let sum = 0;
  for (let k = 0; k <= POINTS; k++) cdf[k] = sum += done[k];
  return { at, cdf };
}

/** (I − Z)⁻¹ into `out` (Z = the moves that land back on their point; row = where the mass came in). */
function invertStay(z: Float64Array, n: number, out: Float64Array) {
  const w = 2 * n;
  const a = new Float64Array(n * w);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) a[i * w + j] = (i === j ? 1 : 0) - z[i * n + j];
    a[i * w + n + i] = 1;
  }
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r * w + c]) > Math.abs(a[pivot * w + c])) pivot = r;
    if (pivot !== c) for (let k = 0; k < w; k++) [a[c * w + k], a[pivot * w + k]] = [a[pivot * w + k], a[c * w + k]];
    const d = a[c * w + c];
    for (let k = 0; k < w; k++) a[c * w + k] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const x = a[r * w + c];
      if (x) for (let k = 0; k < w; k++) a[r * w + k] -= x * a[c * w + k];
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out[i * n + j] = a[i * w + n + j];
}

/** The meso a share `q` stays within. */
export function starCostAt(dist: StarCostDist, q: number): number {
  const { at, cdf } = dist;
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid] >= q - 1e-12) hi = mid;
    else lo = mid + 1;
  }
  return at[lo];
}

/** The share that gets there within `meso`. */
export function starShareAt(dist: StarCostDist, meso: number): number {
  const { at, cdf } = dist;
  if (meso < at[0]) return 0;
  let lo = 0;
  let hi = at.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (at[mid] <= meso * (1 + 1e-12)) lo = mid;
    else hi = mid - 1;
  }
  return cdf[lo];
}
