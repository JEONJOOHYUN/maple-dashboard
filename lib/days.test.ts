import assert from "node:assert/strict";
import { test } from "node:test";
import { WEEKDAYS, clampMonth, monthCells, monthLead, monthLength, monthSteps, monthsOf, topDays, weekdayLetter, weekdayOf } from "./days.ts";

test("weeks start on Sunday; a day's weekday does not move with the time zone", () => {
  assert.equal(WEEKDAYS.join(""), "일월화수목금토");
  assert.equal(weekdayOf("2026-11-22"), 0);
  assert.equal(weekdayLetter("2026-11-25"), "수");
});

test("a month's length and the blank cells before its 1st", () => {
  assert.deepEqual([monthLength("2026-02"), monthLength("2028-02"), monthLength("2026-12")], [28, 29, 31]);
  assert.equal(monthLead("2026-11"), 0, "2026-11-01 is a Sunday");
  assert.equal(monthLead("2026-12"), 2, "2026-12-01 is a Tuesday");
});

test("a month's cells: blanks before the 1st and after the last day, whole weeks", () => {
  const dec = monthCells("2026-12");
  assert.equal(dec.length % 7, 0);
  assert.deepEqual(dec.slice(0, 3), [null, null, "2026-12-01"]);
  assert.equal(dec.filter(Boolean).length, 31);
  assert.equal(dec.at(-1), null, "2026-12-31 is a Thursday: two blanks after it");
  // 2026-02 starts on a Sunday and has 28 days: exactly four rows, no blank at all.
  assert.deepEqual(monthCells("2026-02").filter((c) => c === null), []);
  assert.equal(monthCells("2026-02").length, 28);
});

test("the months of a year, and a month kept inside a range", () => {
  assert.deepEqual(monthsOf(2026).slice(0, 2), ["2026-01", "2026-02"]);
  assert.equal(monthsOf(2026).at(-1), "2026-12");
  assert.equal(monthsOf(2026).length, 12);
  assert.equal(clampMonth("2025-06", "2026-01", "2026-12"), "2026-01");
  assert.equal(clampMonth("2027-02", "2026-01", "2026-12"), "2026-12");
  assert.equal(clampMonth("2026-05", "2026-01", "2026-12"), "2026-05");
});

test("stepping a calendar by month or by year stops at the range's ends", () => {
  assert.deepEqual(monthSteps("2026-01", "month", "2026-01", "2026-12"), { canBack: false, canNext: true, step: 1 });
  assert.deepEqual(monthSteps("2026-12", "month", "2026-01", "2026-12"), { canBack: true, canNext: false, step: 1 });
  // By year: the year counts, not the month inside it.
  assert.deepEqual(monthSteps("2026-06", "year", "2025-11", "2026-03"), { canBack: true, canNext: false, step: 12 });
});

test("the best days: the highest first, none at 0 or below, ties as ordered", () => {
  const days = [
    { day: "a", v: 3 },
    { day: "b", v: 0 },
    { day: "c", v: 9 },
    { day: "d", v: 3 },
    { day: "e", v: -2 },
    { day: "f", v: 5 },
  ];
  assert.deepEqual(topDays(days, (d) => d.v).map((d) => d.day), ["c", "f", "a"]);
  assert.deepEqual(topDays(days, (d) => d.v, 5).map((d) => d.day), ["c", "f", "a", "d"]);
  assert.deepEqual(topDays(days, (d) => d.v, 4, (x, y) => y.day.localeCompare(x.day)).map((d) => d.day), ["c", "f", "d", "a"]);
  assert.deepEqual(topDays([], (d: { v: number }) => d.v), []);
});
