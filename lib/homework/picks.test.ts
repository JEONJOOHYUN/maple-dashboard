import assert from "node:assert/strict";
import { test } from "node:test";
import { accountHomework, charHomework, type HomeworkState } from "./model.ts";
import { applyPicks, bossPick, contentPick, gamePicks, splitPick } from "./picks.ts";

const boss = (content_name: string, difficulty: string, registered: boolean, cleared: boolean, cycle = "bossWeekly") => ({
  content_name,
  difficulty,
  cycle,
  registration_flag: String(registered),
  complete_flag: String(cleared),
});
const state: HomeworkState = {
  boss_contents: [boss("스우", "hard", false, false), boss("스우", "extreme", true, true), boss("발드릭스", "normal", true, false), boss("발드릭스", "hard", false, true), boss("듄켈", "hard", false, false), boss("검은 마법사", "extreme", true, false, "bossMonthly")],
  daily_contents: [
    { content_name: "몬스터파크", type: "contents", registration_flag: "true", now_count: 14, max_count: 14 },
    { content_name: "[일일 퀘스트] 탈라하트 고대신의 힘 조사", type: "quest", registration_flag: "false", quest_state: "2" },
    { content_name: "[일일 퀘스트] 기어드락 크로노스의 잔재 수집", type: "quest", registration_flag: "true", quest_state: "0" },
  ],
  weekly_contents: [{ content_name: "[길드] 지하 수로", type: "contents", registration_flag: "true", now_count: 0, max_count: 0 }],
};
const names = (items: { name: string; diff?: string; done: boolean }[]) => items.map((i) => `${i.name}${i.diff ? ` ${i.diff}` : ""}${i.done ? " ✓" : ""}`);

test("keys: split back, and anything else refused", () => {
  assert.deepEqual(splitPick(bossPick("bossWeekly", "진 힐라")), { kind: "bossWeekly", name: "진 힐라" });
  assert.deepEqual(splitPick(contentPick("daily", "[길드] 지하 수로")), { kind: "daily", name: "[길드] 지하 수로" });
  for (const bad of ["", "daily|", "|x", "bossYearly|x", "x"]) assert.equal(splitPick(bad), null, bad);
});

test("the game's registrations as picks", () => {
  assert.deepEqual(gamePicks(state), {
    "daily|몬스터파크": true,
    "daily|[일일 퀘스트] 기어드락 크로노스의 잔재 수집": true,
    "weekly|[길드] 지하 수로": true,
    "bossWeekly|스우": "extreme",
    "bossWeekly|발드릭스": "normal",
    "bossMonthly|검은 마법사": "extreme",
  });
});

test("no picks: the same answer object", () => {
  assert.equal(applyPicks(state, {}), state);
});

test("picks count like the game's own registrations", () => {
  const picked = applyPicks(state, {
    "daily|[일일 퀘스트] 탈라하트 고대신의 힘 조사": true,
    "daily|[일일 퀘스트] 기어드락 크로노스의 잔재 수집": false,
    "bossWeekly|발드릭스": "hard",
    "bossWeekly|스우": "",
    "bossWeekly|듄켈": "hard",
  });
  const hw = charHomework(picked);
  assert.deepEqual(names(hw.today.items), ["탈라하트 고대신의 힘 조사 ✓"]);
  // 발드릭스: picked at the difficulty it was cleared at; 스우 taken off though cleared; 듄켈 added, not done.
  assert.deepEqual(names(hw.bosses.items).sort(), ["듄켈 하드", "발드릭스 하드 ✓"]);
  assert.deepEqual(names(hw.monthly.items), ["검은 마법사 익스트림"]);
  // The game's answer is left as it was.
  assert.equal(charHomework(state).bosses.items.length, 2);
});

test("a picked row the answer leaves out is added as not done", () => {
  const thin: HomeworkState = { boss_contents: [], daily_contents: [], weekly_contents: [] };
  const hw = charHomework(applyPicks(thin, { "weekly|무릉도장": true, "bossWeekly|듄켈": "hard", "weekly|에르다 스펙트럼": false }));
  assert.deepEqual(names(hw.week.items), ["무릉도장"]);
  assert.deepEqual(names(hw.bosses.items), ["듄켈 하드"]);
});

test("account-wide rows follow the account's picks", () => {
  const hidden = applyPicks(state, { "daily|몬스터파크": false });
  assert.deepEqual(accountHomework([hidden]).today.items, []);
  assert.equal(accountHomework([state]).today.items.length, 1);
});

test("daily bosses count for today, picked or registered in the game", () => {
  const day: HomeworkState = {
    boss_contents: [boss("자쿰", "easy", true, false, "bossDaily"), boss("혼테일", "normal", false, false, "bossDaily"), boss("혼테일", "chaos", false, true, "bossDaily")],
    daily_contents: [],
  };
  assert.deepEqual(names(charHomework(day).today.items), ["자쿰 이지"]);
  // Picked at normal, cleared at chaos: done, as a weekly boss cleared at another difficulty is.
  assert.deepEqual(names(charHomework(applyPicks(day, { "bossDaily|혼테일": "normal", "bossDaily|자쿰": "" })).today.items), ["혼테일 노멀 ✓"]);
});
