import { test } from "node:test";
import assert from "node:assert/strict";
import { joined, syncGate, type BossSync } from "./sync-gate.ts";

/** A gate whose runs end when the test says so, counting runs and spent allowance. */
function harness(allowance = Infinity) {
  let time = 0;
  const pending: ((r: BossSync) => void)[] = [];
  const counts = { runs: 0, spent: 0 };
  const sync = syncGate({
    run: () => {
      counts.runs++;
      return new Promise<BossSync>((resolve) => pending.push(resolve));
    },
    allow: async () => ++counts.spent <= allowance,
    recentMs: 30_000,
    clock: () => time,
  });
  const tick = () => new Promise((r) => setImmediate(r));
  return { sync, counts, pending, tick, later: (ms: number) => void (time += ms) };
}

test("calls while a sync runs wait for it: one run, one count", async () => {
  const h = harness();
  const a = h.sync("m");
  const b = h.sync("m");
  await h.tick();
  assert.equal(h.counts.runs, 1);
  h.pending.shift()!("changed");
  assert.equal(await a, "changed");
  assert.equal(await b, "changed");
  assert.equal(h.counts.spent, 1);
});

test("a sync that just ended answers again without spending; later ones run", async () => {
  const h = harness();
  const first = h.sync("m");
  await h.tick();
  h.pending.shift()!("same");
  assert.equal(await first, "same");
  h.later(10_000);
  assert.equal(await h.sync("m"), "same");
  assert.equal(h.counts.spent, 1);
  h.later(25_000);
  const next = h.sync("m");
  await h.tick();
  assert.equal(h.counts.runs, 2);
  h.pending.shift()!("same");
  await next;
  assert.equal(h.counts.spent, 2);
});

test("a fresh call during a run asks one more run after it, and never takes an ended answer", async () => {
  const h = harness();
  const a = h.sync("m", true);
  await h.tick();
  const b = h.sync("m", true);
  const c = h.sync("m", true);
  h.pending.shift()!("changed");
  await h.tick();
  await h.tick();
  assert.equal(h.counts.runs, 2);
  h.pending.shift()!("same");
  // The first run wrote rows: the caller still learns of them.
  assert.equal(await a, "changed");
  assert.equal(await b, "changed");
  assert.equal(await c, "changed");
  const d = h.sync("m", true);
  await h.tick();
  assert.equal(h.counts.runs, 3);
  h.pending.shift()!("same");
  assert.equal(await d, "same");
});

test("past the allowance nothing runs; a failure is not given again", async () => {
  const h = harness(1);
  const a = h.sync("m");
  await h.tick();
  h.pending.shift()!("failed");
  assert.equal(await a, "failed");
  assert.equal(await h.sync("m"), "limited");
  assert.equal(h.counts.runs, 1);
});

test("members do not share a sync", async () => {
  const h = harness();
  const a = h.sync("m");
  const b = h.sync("n");
  await h.tick();
  assert.equal(h.counts.runs, 2);
  h.pending.shift()!("same");
  h.pending.shift()!("none");
  assert.deepEqual([await a, await b], ["same", "none"]);
});

test("two runs answer as one", () => {
  assert.equal(joined(null, "same-late"), "same-late");
  assert.equal(joined("changed", "same"), "changed");
  assert.equal(joined("changed", "same-late"), "changed-late");
  assert.equal(joined("changed", "failed"), "changed-late");
  assert.equal(joined("same", "changed-late"), "changed-late");
  assert.equal(joined("same", "failed"), "failed");
});
