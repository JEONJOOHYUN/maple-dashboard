import assert from "node:assert/strict";
import test from "node:test";
import { HOLIDAYS, noticeTime } from "./notice-time.ts";

test("the notice goes up on Friday 10:00 KST, a working day earlier when Friday is a holiday", () => {
  // An ordinary week: Friday 2026-12-11 10:00 KST.
  assert.deepEqual(noticeTime("2026-12-13"), { date: "2026-12-11", at: Date.parse("2026-12-11T01:00:00Z") });
  // Christmas 2026 is a Friday: Thursday the 24th.
  assert.equal(noticeTime("2026-12-27").date, "2026-12-24");
  // New Year's Day 2027 is a Friday too.
  assert.equal(noticeTime("2027-01-03").date, "2026-12-31");
  // Thursday and Friday both off (as in Chuseok 2023): Wednesday.
  assert.equal(noticeTime("2023-10-01", new Set(["2023-09-28", "2023-09-29"])).date, "2023-09-27");
  // A Thursday holiday alone leaves Friday as it is (Buddha's Birthday 2027-05-13).
  assert.equal(noticeTime("2027-05-16").date, "2027-05-14");
});

test("the holiday list holds only dates", () => {
  for (const d of HOLIDAYS) assert.match(d, /^\d{4}-\d{2}-\d{2}$/);
});
