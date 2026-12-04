import assert from "node:assert/strict";
import { test } from "node:test";
import { WEEKDAYS, monthLead, monthLength, weekdayLetter, weekdayOf } from "./days.ts";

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
