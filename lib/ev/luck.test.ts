import assert from "node:assert/strict";
import { test } from "node:test";
import { costShare, fingerprint, seeded, shareWithin, topText, triesAt, tryShare } from "./luck.ts";

const near = (actual: number, expected: number, tolerance: number, label: string) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} is not within ${tolerance} of ${expected}`);

test("shareWithin is the inverse of triesAt", () => {
  for (const p of [0.0141, 0.2, 0.003]) {
    for (const q of [0.1, 0.25, 0.5, 0.9, 0.99]) {
      const n = triesAt(p, q);
      assert.ok(shareWithin(p, n) >= q - 1e-12 && shareWithin(p, n - 1) < q, `p ${p} q ${q}`);
    }
  }
  // The average of a 1.41% roll (70.9 rolls) is about 상위 63%.
  near(shareWithin(0.0141, Math.round(1 / 0.0141)), 0.632, 0.005, "average");
  assert.equal(shareWithin(0.01, 214, 214), 1, "the guarantee");
  assert.equal(shareWithin(0.5, 0), 0);
  // Back and forth from a count lands on the same count (it came back as 22 for 21).
  for (const n of [1, 21, 70, 333]) assert.equal(triesAt(0.0141, shareWithin(0.0141, n)), n, `count ${n}`);
});

test("topText", () => {
  assert.equal(topText(0.084), "상위 8.4%");
  assert.equal(topText(0.632), "상위 63%");
  assert.equal(topText(0.0061), "상위 0.61%");
  assert.equal(topText(0.00001), "상위 0.01% 안");
});

test("costShare: one stretch is exact, two match a brute draw", () => {
  assert.equal(costShare([{ p: 0.0141, cap: 0, cost: 4.5e7, n: 21 }], "a"), shareWithin(0.0141, 21));
  // Grade up (5%, guarantee 30) then an option (2%), different meso per roll.
  const parts = [
    { p: 0.05, cap: 30, cost: 1e7, n: 12 },
    { p: 0.02, cap: 0, cost: 3e7, n: 40 },
  ];
  const budget = 12 * 1e7 + 40 * 3e7;
  const rand = seeded("check");
  const draw = (p: number, cap: number) => {
    let n = 1;
    while (rand() >= p && (cap === 0 || n < cap)) n++;
    return n;
  };
  let hit = 0;
  const N = 200_000;
  for (let i = 0; i < N; i++) if (draw(0.05, 30) * 1e7 + draw(0.02, 0) * 3e7 <= budget) hit++;
  near(costShare(parts, "b")!, hit / N, 0.01, "two stretches");
  assert.equal(costShare(parts, "b"), costShare(parts, "b"), "fixed per key");
  assert.equal(costShare([{ p: 0, cap: 0, cost: 1, n: 3 }], "c"), null, "a stretch with no chance");
});

test("tryShare: n rolls ending in the hit match the geometric share", () => {
  // A roll worth W when it hits (the average cost), −c otherwise: the n-th roll hits.
  const p = 0.05;
  const c = 1;
  const W = 1 / p;
  for (const n of [1, 5, 20, 60]) {
    const tries = Array.from({ length: n }, () => ({ p, d: 0, gains: [W - c, -c, -c] as const }));
    near(tryShare(tries, W - n * c, `g${n}`)!, shareWithin(p, n), 0.02, `n ${n}`);
  }
  assert.equal(tryShare([], 0, "none"), null);
});

test("fingerprint tells apart odds that big worths would drown in a sum", () => {
  const base = [0.01, 0.198, 5e10, -1e9, -3e11];
  assert.equal(fingerprint(base), fingerprint([...base]));
  assert.notEqual(fingerprint(base), fingerprint([0.01, 0, 5e10, -1e9, -3e11]), "destroy chance gone (prevention)");
  assert.notEqual(fingerprint([1, 23]), fingerprint([12, 3]), "where one number ends");
});
