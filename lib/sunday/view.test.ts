import assert from "node:assert/strict";
import test from "node:test";
import { SUNDAYS } from "./history.ts";
import { getSundayHomeData, getSundayPageData } from "./view.ts";

const upTo = (date: string) => SUNDAYS.filter((w) => w.date <= date);

test("the week rolls over at Monday 00:00 KST: Sunday stays 'today' until then", () => {
  const weeks = upTo("2026-11-08");
  // Sunday 2026-11-08 23:59:59 KST
  const sunday = getSundayPageData(new Date("2026-11-08T14:59:59Z"), weeks);
  assert.equal(sunday.thisWeek.date, "2026-11-08");
  assert.equal(sunday.thisWeek.isToday, true);
  assert.ok(sunday.thisWeek.recorded);
  assert.equal(sunday.prediction.date, "2026-11-15");
  // Monday 2026-11-09 00:00:00 KST: the coming Sunday, before its notice
  const monday = getSundayPageData(new Date("2026-11-08T15:00:00Z"), weeks);
  assert.equal(monday.thisWeek.date, "2026-11-15");
  assert.equal(monday.thisWeek.isToday, false);
  assert.equal(monday.thisWeek.recorded, null);
  assert.equal(monday.thisWeek.announced, false);
  assert.equal(monday.prediction.date, "2026-11-15");
});

test("the notice counts as out from Friday 10:00 KST", () => {
  const weeks = upTo("2026-11-08");
  assert.equal(getSundayPageData(new Date("2026-11-13T00:59:59Z"), weeks).thisWeek.announced, false);
  assert.equal(getSundayPageData(new Date("2026-11-13T01:00:00Z"), weeks).thisWeek.announced, true);
});

test("shining / miracle as one Sunday each, the same on both pages", () => {
  const weeks = upTo("2026-11-08");
  const dates = (now: string) =>
    Object.fromEntries(getSundayPageData(new Date(now), weeks).prediction.bigDays.map((d) => [d.id, [d.date, d.dateLabel]]));
  const wed = dates("2026-11-11T03:00:00Z");
  assert.deepEqual(Object.keys(wed), ["shining", "miracle"]);
  // Never before the predicted Sunday (11-15), and the home tile reads the very same dates.
  for (const [date] of Object.values(wed)) assert.ok(date >= "2026-11-15");
  const home = getSundayHomeData(new Date("2026-11-11T03:00:00Z"), weeks).prediction.bigDays;
  assert.deepEqual(Object.fromEntries(home.map((d) => [d.id, [d.date, d.dateLabel]])), wed);
});
