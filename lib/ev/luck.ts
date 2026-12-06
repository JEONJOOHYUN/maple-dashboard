// Shared "how many tries" helpers for the expected-value calculator tabs.

/** Tries until the first success (geometric). With `cap`, the try at `cap` is guaranteed. */
export function averageTries(p: number, cap = 0): number {
  if (p >= 1) return 1;
  if (p <= 0) return cap > 0 ? cap : Infinity;
  return cap > 0 ? (1 - (1 - p) ** cap) / p : 1 / p;
}

/** Smallest n with P(success within n tries) ≥ q. */
export function triesAt(p: number, q: number, cap = 0): number {
  if (p >= 1) return 1;
  if (p <= 0) return cap > 0 ? cap : Infinity;
  // A hair under the next count: a share worked out from n tries (shareWithin) comes back as n, not n + 1.
  const n = Math.max(1, Math.ceil(Math.log(1 - q) / Math.log(1 - p) - 1e-9));
  return cap > 0 ? Math.min(cap, n) : n;
}

/** `short` = the words alone, for a line that names all three in a row (the flame tab's result card). */
export const LUCK_LEVELS = [
  { label: "운 좋으면 (상위 10%)", short: "운 좋으면", q: 0.1 },
  { label: "절반은 (상위 50%)", short: "절반은", q: 0.5 },
  { label: "운 나쁘면 (상위 90%)", short: "운 나쁘면", q: 0.9 },
] as const;

/** Percentile of a discrete distribution given as P(N = k + 1) for k = 0, 1, … */
export function percentileOf(dist: number[], q: number): number {
  let c = 0;
  for (let k = 0; k < dist.length; k++) {
    c += dist[k];
    if (c >= q - 1e-12) return k + 1;
  }
  return dist.length;
}

// "상위 n%" everywhere = the share of people who would have done as well or better: for a cost, the share that
// finishes within it. So the 운 좋으면 box (상위 10%) is triesAt(p, 0.1), and the average lands near 상위 63%.

/** Share of people who finish within `n` tries (the inverse of triesAt). */
export function shareWithin(p: number, n: number, cap = 0): number {
  if (!(n >= 1)) return 0;
  if (p >= 1 || (cap > 0 && n >= cap)) return 1;
  if (p <= 0) return 0;
  return 1 - (1 - p) ** n;
}

/** "상위 8.4%". */
export function topText(q: number): string {
  const v = Math.min(100, Math.max(0, q * 100));
  if (v < 0.01) return "상위 0.01% 안";
  return `상위 ${v >= 10 ? Math.round(v) : v >= 1 ? +v.toFixed(1) : +v.toFixed(2)}%`;
}

/** The same cut points as LUCK_LEVELS (10 · 50 · 90). */
export const luckWord = (q: number) => (q <= 0.1 ? "운 아주 좋은 편" : q <= 0.35 ? "운 좋은 편" : q <= 0.65 ? "보통" : q <= 0.9 ? "운 나쁜 편" : "운 아주 나쁜 편");

/** A short fingerprint of a list of numbers (two 32-bit hashes of their exact text): part of a cache key. */
export function fingerprint(values: Iterable<number>): string {
  let a = 2166136261;
  let b = 5381;
  for (const v of values) {
    const s = String(v);
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 16777619);
      b = (Math.imul(b, 33) + c) | 0;
    }
    a = Math.imul(a ^ 44, 16777619);
    b = (Math.imul(b, 33) + 44) | 0;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** A fixed stream of numbers in [0, 1) per key: a share drawn from samples reads the same on every visit. */
export function seeded(key: string): () => number {
  let a = 2166136261;
  for (let i = 0; i < key.length; i++) a = Math.imul(a ^ key.charCodeAt(i), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tries until the first success for a draw `u` in [0, 1) (at most `cap`, 0 = no cap). */
export const drawTries = (p: number, cap: number, u: number) => {
  const n = p >= 1 ? 1 : Math.max(1, Math.ceil(Math.log(1 - u) / Math.log(1 - p)));
  return cap > 0 ? Math.min(cap, n) : n;
};

/** From `n` draws (`xs` sorted; draws past its end left out): the cost a share `q` stays within. */
export const drawnAt = (xs: Float64Array, n: number, q: number) => xs[Math.min(xs.length - 1, Math.max(0, Math.ceil(q * n) - 1))];

/** From `n` draws (`xs` sorted): the share that stays within `amount`. */
export function drawnShare(xs: Float64Array, n: number, amount: number): number {
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= amount) lo = mid + 1;
    else hi = mid;
  }
  return lo / n;
}

/** One stretch of rolls toward one result: chance per roll, guarantee (0 = none), meso per roll, rolls it took. */
export type CostPart = { p: number; cap: number; cost: number; n: number };

/**
 * Share of people who reach the same results, one stretch after the other, for at most the meso these rolls cost.
 * One stretch is exact; with more, the costliest stretch stays exact and the others are drawn (fixed per `key`).
 */
export function costShare(parts: CostPart[], key: string, samples = 2000): number | null {
  const used = parts.filter((x) => x.cost > 0 && x.n > 0);
  if (!used.length || used.some((x) => !(x.p > 0))) return null;
  const budget = used.reduce((sum, x) => sum + x.cost * x.n, 0) * (1 + 1e-9);
  let k = 0;
  used.forEach((x, i) => x.cost * averageTries(x.p, x.cap) > used[k].cost * averageTries(used[k].p, used[k].cap) && (k = i));
  const last = used[k];
  const rest = used.filter((_, i) => i !== k);
  const inner = (left: number) => (left < last.cost ? 0 : shareWithin(last.p, Math.floor(left / last.cost), last.cap));
  if (!rest.length) return inner(budget);
  const rand = seeded(key);
  let sum = 0;
  for (let m = 0; m < samples; m++) {
    let left = budget;
    for (const x of rest) left -= x.cost * drawTries(x.p, x.cap, rand());
    sum += inner(left);
  }
  return sum / samples;
}

const kept = new Map<string, number | null>();
/**
 * A drawn share, kept per record (`at` names the piece and what it holds): switching periods and events reuses it
 * instead of drawing again.
 */
export function keptShare(at: string, work: () => number | null): number | null {
  if (!kept.has(at)) {
    if (kept.size > 4000) kept.clear();
    kept.set(at, work());
  }
  return kept.get(at)!;
}

/**
 * `obj.share` worked out the first time something reads it: a share takes up to tens of ms for a whole account,
 * and a screen shows a few items at a time (a page of cards, the top of a ranking).
 */
export function shareWhenRead<T extends { share: number | null }>(obj: T, at: string, work: () => number | null): T {
  Object.defineProperty(obj, "share", { get: () => keptShare(at, work), enumerable: true, configurable: true });
  return obj;
}

/** One try with three outcomes: chances of success and destroy, and what each outcome is worth (success, fail, destroy). */
export type TryOdds = { p: number; d: number; gains: readonly [number, number, number] };

/**
 * Share of people who, making the same tries, end at least `actual` (the sum of what the tries were worth) — drawn,
 * fixed per `key`. Fewer samples for long records keeps one item under about a million draws.
 */
export function tryShare(tries: TryOdds[], actual: number, key: string): number | null {
  const n = tries.length;
  if (!n) return null;
  const samples = n <= 500 ? 2000 : Math.max(300, Math.floor(1e6 / n));
  const p = Float64Array.from(tries, (t) => t.p);
  const pd = Float64Array.from(tries, (t) => t.p + t.d);
  const gs = Float64Array.from(tries, (t) => t.gains[0]);
  const gf = Float64Array.from(tries, (t) => t.gains[1]);
  const gd = Float64Array.from(tries, (t) => t.gains[2]);
  const floor = actual - Math.abs(actual) * 1e-9 - 1;
  const rand = seeded(key);
  let hit = 0;
  for (let m = 0; m < samples; m++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const u = rand();
      sum += u < p[i] ? gs[i] : u < pd[i] ? gd[i] : gf[i];
    }
    if (sum >= floor) hit++;
  }
  return hit / samples;
}
