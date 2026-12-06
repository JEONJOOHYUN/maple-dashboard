import assert from "node:assert/strict";
import { test } from "node:test";
import { baseCost, maxStarFor, rates, starCostAt, starCostDist, starCostDraw, starDrawable, starFinder, starRange, starShareAt, starSteps, type StarOptions } from "./starforce.ts";
import { seeded } from "./luck.ts";

const base: StarOptions = {
  level: 200,
  event: "none",
  mvp: "none",
  pcRoom: false,
  starCatch: true,
  spareMeso: 0,
  protect: "auto",
  restore: "auto",
};

const near = (actual: number, expected: number, tolerance: number, label: string) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} is not within ${tolerance} of ${expected}`);

test("try cost follows the formula", () => {
  // 29→30 at Lv.200 is about 3.89억.
  near(baseCost(200, 29), 389_360_000, 100_000, "29→30");
  // Stars 0~9 use (S+1)/36.
  assert.equal(baseCost(200, 0), Math.round((1000 + 200 ** 3 / 36) / 100) * 100);
});

test("star catch matches the table", () => {
  const r15 = rates(15, { event: "none", starCatch: true });
  near(r15.success, 0.315, 1e-9, "15 success");
  near(r15.destroy, 0.02055, 1e-6, "15 destroy");
  const r29 = rates(29, { event: "none", starCatch: true });
  near(r29.destroy, 0.1979, 1e-4, "29 destroy");
  // The Sunday destroy cut is 30 % multiplicative.
  near(rates(15, { event: "destroy30", starCatch: true }).destroy, 0.014385, 1e-6, "15 destroy -30%");
});

test("max star by item level", () => {
  assert.equal(maxStarFor(160), 30);
  assert.equal(maxStarFor(130), 20);
  assert.equal(starSteps({ ...base, level: 130 }).length, 20);
});

test("cheapest choice per star matches the break-even table (Lv.200, no event)", () => {
  const pick = (spareEok: number, star: number) => {
    const s = starSteps({ ...base, spareMeso: spareEok * 1e8 })[star];
    return s.protect ? "protect" : s.restore ? "restore" : "floor";
  };
  // 15성 restore below 65.08억, prevention above.
  assert.equal(pick(64, 15), "restore");
  assert.equal(pick(66.5, 15), "protect");
  // 16성: 12성 below 27.11억, restore up to 71.25억, prevention above.
  assert.equal(pick(25, 16), "floor");
  assert.equal(pick(40, 16), "restore");
  assert.equal(pick(72.5, 16), "protect");
  // 17성: 12성 below 23.63억, prevention above.
  assert.equal(pick(23, 17), "floor");
  assert.equal(pick(24.5, 17), "protect");
  // 19성 always 12성, 20 · 22성 always restore.
  for (const spare of [1, 50, 300]) {
    assert.equal(pick(spare, 19), "floor");
    assert.equal(pick(spare, 20), "restore");
    assert.equal(pick(spare, 22), "restore");
  }
});

test("manual choices are respected", () => {
  const steps = starSteps({ ...base, spareMeso: 10e8, protect: [15, 16, 17], restore: [] });
  assert.ok(steps[15].protect && steps[16].protect && steps[17].protect);
  assert.equal(steps[15].destroys, 0);
  assert.ok(!steps[18].restore);
  const none = starSteps({ ...base, spareMeso: 10e8, protect: [], restore: [] });
  assert.ok(none.slice(15, 23).every((s) => !s.protect && !s.restore));
});

test("ranges add up and grow with the spare price", () => {
  const steps = starSteps(base);
  const a = starRange(steps, 12, 17);
  const b = starRange(steps, 17, 22);
  const all = starRange(steps, 12, 22);
  near(a.meso + b.meso, all.meso, 1, "range sum");
  const pricey = starRange(starSteps({ ...base, spareMeso: 30e8 }), 12, 22);
  assert.ok(pricey.meso > all.meso);
  // Below 15 nothing can break and tries are 1/p.
  const low = starRange(steps, 0, 1);
  near(low.tries, 1 / 0.9975, 1e-9, "0→1 tries");
  assert.equal(low.destroys, 0);
});

test("cumulative cost (컴언 Lv.200, Shining, no MVP / PC room, spare 190억, optimized)", () => {
  // Table checked on 2026-11-08 (12성 start, cumulative 억 메소).
  const steps = starSteps({ ...base, event: "shining", spareMeso: 190e8 });
  const checked: [number, number][] = [
    [13, 0.63],
    [15, 4.33],
    [17, 17.64],
    [18, 40.05],
    [19, 120.97],
    [20, 263.15],
    [21, 369.92],
    [22, 696.39],
    [23, 1653],
    [25, 13348],
  ];
  for (const [to, eok] of checked) {
    const got = starRange(steps, 12, to).meso / 1e8;
    assert.ok(Math.abs(got - eok) <= Math.max(0.02, eok * 0.0005), `12→${to}: ${got} vs ${eok}`);
  }
  // Prevention at 15 · 16 · 17, restore at 18.
  assert.deepEqual(steps.filter((s) => s.protect).map((s) => s.star), [15, 16, 17]);
  assert.deepEqual(steps.filter((s) => s.restore).map((s) => s.star), [18]);
});

test("max star: level bands, and an item's own cap below them", () => {
  const cases: [number, number][] = [[90, 5], [94, 5], [95, 8], [107, 8], [108, 10], [117, 10], [118, 15], [127, 15], [128, 20], [130, 20], [135, 20], [137, 20], [138, 30], [140, 30], [250, 30]];
  for (const [level, max] of cases) assert.equal(maxStarFor(level), max, `Lv.${level}`);
  const base: Omit<StarOptions, "level"> = { event: "none", mvp: "none", pcRoom: false, starCatch: true, spareMeso: 0, protect: [], restore: [] };
  assert.equal(starSteps({ ...base, level: 135 }).length, 20);
  assert.equal(starSteps({ ...base, level: 250 }).length, 30);
  // 데스티니 무기(2차): Lv.250 but 25 stars at most; the steps below the cap do not change.
  const capped = starSteps({ ...base, level: 250, maxStar: 25 });
  assert.equal(capped.length, 25);
  assert.equal(capped[24].meso, starSteps({ ...base, level: 250 })[24].meso);
  // A cap above the level rule does nothing.
  assert.equal(starSteps({ ...base, level: 130, maxStar: 25 }).length, 20);
});

test("cost spread: its average is the table's, and the two look-ups undo each other", () => {
  const cases: [Partial<StarOptions>, number, number][] = [
    [{}, 12, 22],
    [{ level: 250, spareMeso: 20e8 }, 0, 22],
    [{ level: 160, spareMeso: 5e8, event: "shining" }, 17, 22],
    [{ spareMeso: 10e8, protect: [15, 16, 17], restore: [] }, 15, 18],
    [{ level: 250, spareMeso: 30e8 }, 22, 25],
    // 29 → 30 makes the cells huge: every move stays in its cell (a destroy rounded up to a cell made this 23× too dear).
    [{ level: 250, spareMeso: 10e8 }, 22, 30],
  ];
  for (const [over, from, to] of cases) {
    const opt = { ...base, ...over };
    const steps = starSteps(opt);
    const dist = starCostDist(steps, opt, from, to)!;
    let mean = 0;
    for (let k = 0; k < dist.cdf.length; k++) mean += dist.at[k] * (dist.cdf[k] - (k ? dist.cdf[k - 1] : 0));
    const want = starRange(steps, from, to).meso;
    near(mean / want, 1, 0.005, `average ${from} → ${to} ${JSON.stringify(over)}`);
    for (const q of [0.1, 0.5, 0.9]) {
      const meso = starCostAt(dist, q);
      const k = dist.at.indexOf(meso);
      assert.ok(starShareAt(dist, meso) >= q - 1e-9 && (k === 0 || starShareAt(dist, dist.at[k - 1]) < q), `q ${q}`);
    }
    // Skewed: most people pay less than the average (a few destroys pull it up).
    assert.ok(starCostAt(dist, 0.5) < want, "median under the average");
  }
  assert.equal(starCostDist(starSteps(base), base, 22, 22), null);
  // One high star: the average is tens of thousands of tries, yet nobody gets there for less than one (Codex review —
  // even steps read "상위 10% = 0 메소").
  const high = { ...base, event: "shining" as const, spareMeso: 190e8 };
  const hs = starSteps(high);
  const one = hs[25].tryCost;
  const d = starCostDist(hs, high, 25, 26)!;
  assert.equal(starShareAt(d, one * 0.99), 0, "nothing under one try");
  assert.ok(starCostAt(d, 0.1) >= one * 0.99 && starCostAt(d, 0.1) <= one * 1.01, "상위 10% = one try (its chance is over 10%)");
});

test("cost draws: exact at one try, the same spread as the points, and only where a draw stays short", () => {
  const high = { ...base, event: "shining" as const, spareMeso: 190e8 };
  const steps = starSteps(high);
  const one = steps[22].tryCost;
  const rand = seeded("one try");
  const N = 20000;
  const xs = Array.from({ length: N }, () => starCostDraw(steps, high, 22, 23, rand));
  // A budget of exactly one try: the share that succeeds on it (Codex review: the points read 0.73% for 15.75%).
  const within = xs.filter((x) => x <= one).length / N;
  near(within, steps[22].success, 0.01, "one try");
  assert.equal(xs.filter((x) => x < one).length, 0, "nothing under one try");
  // Draws and points agree where both can be used.
  const opt = { ...base, spareMeso: 10e8 };
  const s2 = starSteps(opt);
  const dist = starCostDist(s2, opt, 12, 22)!;
  const r2 = seeded("spread");
  const ys = Array.from({ length: N }, () => starCostDraw(s2, opt, 12, 22, r2)).sort((a, b) => a - b);
  for (const q of [0.1, 0.5, 0.9]) near(ys[Math.floor(q * N)] / starCostAt(dist, q), 1, 0.03, `q ${q}`);
  assert.ok(starDrawable(s2, 12, 22) && !starDrawable(starSteps({ ...base, level: 250, spareMeso: 10e8 }), 22, 30));
});

test("finder past the draws: the cheap end is still exact (26 → 27, hundreds of destroys)", () => {
  const high = { ...base, event: "shining" as const, spareMeso: 190e8 };
  const steps = starSteps(high);
  assert.ok(!starDrawable(steps, 26, 27), "worked out on points");
  const one = steps[26].tryCost;
  const f = starFinder(steps, high, 26, 27, seeded("26"))!;
  // Codex review: the points alone read 2.60% for the 7.35% of one try, and the same just under it.
  near(f.shareAt(one), steps[26].success, 0.012, "one try");
  assert.equal(f.shareAt(one * 0.9999), 0, "under one try");
  for (const q of [0.03, 0.5, 0.9]) assert.ok(f.shareAt(f.atShare(q)) >= q - 1e-9, `q ${q}`);
  assert.ok(f.atShare(0.9) > f.atShare(0.5) && f.atShare(0.5) > f.atShare(0.03));
});
