import assert from "node:assert/strict";
import { test } from "node:test";
import { charHomework, type HomeworkState } from "./model.ts";
import { dailyBehind, dailyPending, fillThin, isThin, latestFull, needsFill, registrationsOf } from "./thin.ts";
import { bossRows } from "../revenue/calc.ts";

const boss = (content_name: string, difficulty: string, registered: boolean, cleared: boolean, cycle = "bossWeekly") => ({
  content_name,
  difficulty,
  cycle,
  registration_flag: String(registered),
  complete_flag: String(cleared),
});
// A full answer lists every boss: padded with unregistered ones as NEXON does (82 rows in 2026-11).
const others = Array.from({ length: 30 }, (_, i) => boss(`다른 보스 ${i}`, "NORMAL", false, false));
const full: HomeworkState = {
  boss_contents: [boss("카오스 벨룸", "CHAOS", true, true), boss("하드 루시드", "HARD", true, true), boss("검은 마법사", "HARD", true, true, "bossMonthly"), ...others],
  daily_contents: [
    { content_name: "몬스터파크", type: "contents", registration_flag: "true", now_count: 14, max_count: 14 },
    { content_name: "[일일 퀘스트] 기억의 늪", type: "quest", registration_flag: "true", quest_state: "2" },
    { content_name: "에르다 스펙트럼", type: "contents", registration_flag: "false", now_count: 0, max_count: 3 },
  ],
  weekly_contents: [],
  weekly_boss_clear_count: 2,
  weekly_boss_clear_limit_count: 12,
};
// Right after the Thursday reset, not logged in since: the monthly clear and one daily row, nothing registered.
const thin: HomeworkState = {
  boss_contents: [boss("검은 마법사", "HARD", false, true, "bossMonthly")],
  daily_contents: [{ content_name: "몬스터파크", type: "contents", registration_flag: "false", now_count: 0, max_count: 14 }],
  weekly_contents: [],
  weekly_boss_clear_count: 0,
  weekly_boss_clear_limit_count: 0,
};

test("thin answer: told apart by its few boss rows", () => {
  assert.equal(isThin(thin), true);
  assert.equal(isThin(full), false);
});

test("thin answer, filled: the registered bosses and dailies are back and not done; what today has cleared stays", () => {
  const before = charHomework(thin);
  assert.equal(before.bosses.total + before.today.total, 0, "read as it comes, nothing is registered — 다 끝남");
  const hw = charHomework(fillThin(thin, registrationsOf(full)));
  assert.deepEqual(hw.bosses.items.map((b) => [b.name, b.done]), [["카오스 벨룸", false], ["하드 루시드", false]]);
  assert.deepEqual(hw.monthly.items.map((b) => [b.name, b.done]), [["검은 마법사", true]]);
  assert.deepEqual(hw.today.items.map((i) => i.done), [false]);
  // Boss revenue reads the same rows: the registered weekly bosses are there, not cleared.
  // A thin answer says the weekly limit is 0: the full one's 12 stands in.
  assert.equal(fillThin(thin, registrationsOf(full)).weekly_boss_clear_limit_count, 12);
  const rows = bossRows(fillThin(thin, registrationsOf(full)));
  assert.equal(rows.filter((r) => !r.monthly && !r.done).length, 2);
});

test("thin answer: a full answer, or nothing to fill from, is left as it came", () => {
  assert.equal(fillThin(full, registrationsOf(full)), full);
  assert.equal(fillThin(thin, null), thin);
});

// Right after the daily reset NEXON can answer a full day with no daily homework registered yet (00:13 on 2026-12-06:
// no daily rows, or every row unflagged), the date already today's.
const dailyEmpty: HomeworkState = { ...full, daily_contents: [] };
const dailyUnflagged: HomeworkState = {
  ...full,
  daily_contents: (full.daily_contents ?? []).map((r) => ({ ...r, registration_flag: "false", now_count: 0, quest_state: r.type === "quest" ? "0" : r.quest_state })),
};

test("daily list not filled yet: told apart, filled from the latest full day as not done, and said to be behind", () => {
  assert.equal(dailyPending(dailyEmpty), true);
  assert.equal(dailyPending(dailyUnflagged), true);
  assert.equal(dailyPending(full), false);
  assert.equal(isThin(dailyEmpty), false);
  assert.equal(needsFill(dailyEmpty), true);
  const reg = registrationsOf(full);
  for (const today of [dailyEmpty, dailyUnflagged]) {
    const hw = charHomework(fillThin(today, reg));
    // The 일일 퀘스트 row is account-wide (counted on the account, not the character): one daily of its own.
    assert.deepEqual([hw.today.done, hw.today.total], [0, 1]);
    assert.equal(dailyBehind(today, reg), true);
  }
  // A character with no daily homework at all: nothing comes back, and it is not behind.
  assert.equal(dailyBehind(dailyEmpty, registrationsOf(dailyEmpty)), false);
  assert.equal(dailyBehind(full, reg), false);
  // Not in since the reset is not NEXON being behind: waiting would not change it.
  assert.equal(dailyBehind(thin, reg), false);
});

test("daily list not filled yet: only the dailies come back, today's own boss list stands", () => {
  // 카오스 벨룸 taken off the in-game scheduler since the full day: it must stay off.
  const today: HomeworkState = { ...dailyEmpty, boss_contents: (full.boss_contents ?? []).map((b) => (b.content_name === "카오스 벨룸" ? { ...b, registration_flag: "false", complete_flag: "false" } : b)) };
  const filled = fillThin(today, registrationsOf(full));
  assert.equal(filled.boss_contents, today.boss_contents);
  assert.deepEqual(charHomework(filled).bosses.items.map((b) => b.name), ["하드 루시드"]);
});

const NOW = Date.parse("2026-11-26T00:30:00+09:00");
const DAYS = Array.from({ length: 14 }, (_, i) => "2026-11-" + String(25 - i).padStart(2, "0"));

test("the latest full day: yesterday not ready, the day before full: the two nearest days are all that is asked", async () => {
  const asked: string[] = [];
  const found = await latestFull(NOW, async (date) => {
    asked.push(date);
    return date === "2026-11-25" ? { kind: "busy" } : { body: full };
  });
  assert.deepEqual(asked, DAYS.slice(0, 2));
  assert.equal(found?.boss_contents?.length, 3, "only the registered rows are kept");
});

test("the latest full day: yesterday not ready and a thin day are skipped, the rest is asked in one go", async () => {
  const asked: string[] = [];
  const found = await latestFull(NOW, async (date) => {
    asked.push(date);
    return date === "2026-11-25" ? { kind: "busy" } : { body: date === "2026-11-24" ? thin : full };
  });
  assert.deepEqual(asked, DAYS);
  assert.equal(found?.boss_contents?.length, 3);
});

test("the latest full day: the days of a go are asked together, and the newest full one wins whatever answers first", async () => {
  let open = 0;
  const most: number[] = [];
  const older: HomeworkState = { ...full, weekly_boss_clear_limit_count: 99 };
  const found = await latestFull(NOW, async (date) => {
    most.push(++open);
    // The older a day, the sooner it answers: the newest full day (11-20) answers last of its go.
    await new Promise((r) => setTimeout(r, Number(date.slice(-2))));
    open--;
    return { body: date > "2026-11-20" ? thin : date === "2026-11-20" ? full : older };
  });
  assert.deepEqual(most, [1, 2, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "two together, then twelve together");
  assert.equal(found?.weekly_boss_clear_limit_count, 12, "11-20, not an older day that answered before it");
});

test("the latest full day: none in 14 days is null; the oldest day past NEXON's reach is skipped", async () => {
  const asked: string[] = [];
  assert.equal(await latestFull(NOW, async (date) => (asked.push(date), date === DAYS[13] ? { kind: "failed" } : { body: thin })), null);
  assert.deepEqual(asked, DAYS);
});

test("the latest full day: any other refusal before a full day throws (so it is not kept as none found), and no further go is asked", async () => {
  // [the refusal, the day it comes on (1 = yesterday), how many days were asked by then]
  for (const [kind, at, calls] of [["failed", 1, 2], ["busy", 2, 2], ["quota", 1, 2], ["badKey", 3, 14]] as const) {
    let n = 0;
    await assert.rejects(latestFull(NOW, async (date) => (n++, date === DAYS[at - 1] ? { kind } : { body: thin })), new RegExp(kind));
    assert.equal(n, calls, kind);
  }
});

test("the latest full day: a refusal on a day older than the full one changes nothing (one by one it was never asked)", async () => {
  const found = await latestFull(NOW, async (date) => (date === DAYS[4] ? { kind: "failed" } : { body: date === DAYS[2] ? full : thin }));
  assert.equal(found?.boss_contents?.length, 3);
});
