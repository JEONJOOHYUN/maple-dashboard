import { test } from "node:test";
import assert from "node:assert/strict";
import { dayOf, narrow, probeDay, settled, spanOf, type Span } from "./clear-day.ts";

/** Asks day by day the way the server does; returns the days found and the days asked for. */
function find(spans: Span[], clearedOn: (string | null)[]) {
  const asked: string[] = [];
  for (let guard = 0; guard < 20; guard++) {
    const day = probeDay(spans);
    if (!day) break;
    asked.push(day);
    // The state of a day has a boss cleared when it was cleared on or before that day (null = before everything).
    spans = spans.map((s, i) => narrow(s, day, clearedOn[i] === null || (clearedOn[i] as string) <= day));
  }
  return { days: spans.map(dayOf), asked };
}

const THU = "2026-11-19";
const WED = "2026-11-25";

test("a week is found in at most three calls, whichever day it was", () => {
  for (let i = 0; i < 7; i++) {
    const on = `2026-11-${19 + i}`;
    const { days, asked } = find([spanOf(THU, WED)], [on]);
    assert.deepEqual(days, [on]);
    assert.ok(asked.length <= 3, `${on}: ${asked.length} calls`);
    // The last day's state is known already (cleared): it is never asked for.
    assert.ok(!asked.includes(WED));
  }
});

test("cleared today (the only day it can be) needs no call", () => {
  const { days, asked } = find([spanOf(THU, THU)], [THU]);
  assert.deepEqual(days, [THU]);
  assert.deepEqual(asked, []);
});

test("one day's answer narrows every boss of the character", () => {
  const spans = [spanOf(THU, WED), spanOf(THU, WED), spanOf(THU, WED)];
  const { days, asked } = find(spans, ["2026-11-19", "2026-11-19", "2026-11-22"]);
  assert.deepEqual(days, ["2026-11-19", "2026-11-19", "2026-11-22"]);
  assert.ok(asked.length <= 5);
  assert.equal(new Set(asked).size, asked.length);
});

test("a monthly boss cleared before the days NEXON answers for is lost, not dated wrong", () => {
  // The month began on the 1st; the oldest day still answered is the 12th.
  const before = find([spanOf("2026-11-12", WED, true)], [null]);
  assert.deepEqual(before.days, [null]);
  assert.deepEqual(before.asked, ["2026-11-12"]);

  // Cleared on the oldest day we can see or before it: the two cannot be told apart.
  assert.deepEqual(find([spanOf("2026-11-12", WED, true)], ["2026-11-12"]).days, [null]);
  // Cleared after it: found like any other.
  assert.deepEqual(find([spanOf("2026-11-12", WED, true)], ["2026-11-20"]).days, ["2026-11-20"]);
  assert.deepEqual(find([spanOf("2026-11-12", WED, true)], ["2026-11-13"]).days, ["2026-11-13"]);
  // A single open day is lost from the start.
  assert.ok(settled(spanOf(WED, WED, true)));
  assert.equal(dayOf(spanOf(WED, WED, true)), null);
});

test("a day outside a span says nothing about it", () => {
  const s = spanOf("2026-11-21", "2026-11-23");
  assert.deepEqual(narrow(s, "2026-11-20", false), s);
  assert.deepEqual(narrow(s, "2026-11-23", true), s);
  assert.deepEqual(narrow(s, "2026-11-24", true), s);
  assert.deepEqual(narrow(s, "2026-11-21", false), { lo: "2026-11-22", hi: "2026-11-23" });
});
