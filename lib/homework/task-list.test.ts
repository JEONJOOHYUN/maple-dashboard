import assert from "node:assert/strict";
import { test } from "node:test";
import { charHomework, type HomeworkState } from "./model.ts";
import { applyPicks } from "./picks.ts";
import { cleanEdits, keptState, taskList, withEdits } from "./task-list.ts";

const state: HomeworkState = {
  daily_contents: [
    { content_name: "몬스터파크", type: "contents", registration_flag: "true" },
    { content_name: "[일일 퀘스트] 새 지역 조사", type: "quest", registration_flag: "false", quest_state: "0" },
  ],
  weekly_contents: [{ content_name: "[길드] 지하 수로", type: "contents", registration_flag: "true" }],
  boss_contents: [
    { content_name: "스우", difficulty: "extreme", cycle: "bossWeekly", registration_flag: "true", complete_flag: "false" },
    { content_name: "시즌 보스 메이린", difficulty: "hard", cycle: "bossWeekly", registration_flag: "false", complete_flag: "false" },
    { content_name: "시즌 보스 메이린", difficulty: "normal", cycle: "bossWeekly", registration_flag: "false", complete_flag: "false" },
  ],
};
const list = taskList(state);
const row = (key: string) =>
  Object.values(list)
    .flatMap((s) => s.flatMap((x) => x.rows))
    .find((r) => r.key === key);

test("the game's order, with what the game has registered", () => {
  assert.deepEqual(
    list.daily.map((s) => s.title),
    ["컨텐츠", "일일 퀘스트"]
  );
  assert.deepEqual(
    list.boss.map((s) => s.title),
    ["일간", "주간", "월간"]
  );
  assert.deepEqual(row("daily|몬스터파크"), { key: "daily|몬스터파크", name: "몬스터파크", level: 105, scope: "world", game: true });
  assert.equal(row("weekly|[길드] 지하 수로")?.name, "지하 수로");
  assert.deepEqual(
    row("bossWeekly|스우")?.diffs?.map((d) => d.label),
    ["노멀", "하드", "익스트림"]
  );
  assert.equal(row("bossWeekly|스우")?.game, "extreme");
  assert.equal(row("bossWeekly|듄켈")?.game, "");
});

test("rows the catalog does not know yet come last in their section", () => {
  assert.deepEqual(list.daily[1].rows.at(-1), { key: "daily|[일일 퀘스트] 새 지역 조사", name: "새 지역 조사", game: false });
  assert.deepEqual(list.boss[1].rows.at(-1), {
    key: "bossWeekly|시즌 보스 메이린",
    name: "시즌 보스 메이린",
    diffs: [
      { id: "normal", label: "노멀" },
      { id: "hard", label: "하드" },
    ],
    game: "",
  });
});

test("what comes back: rows of the list, each with its own kind of value", () => {
  assert.deepEqual(
    cleanEdits(
      {
        "daily|몬스터파크": true, // same as the game
        "weekly|무릉도장": true,
        "bossWeekly|스우": "",
        "bossWeekly|듄켈": "hard",
        "bossWeekly|발드릭스": "easy", // no easy 발드릭스
        "bossWeekly|없는 보스": "hard",
        "weekly|[길드] 지하 수로": "yes",
      },
      list
    ),
    { "daily|몬스터파크": true, "weekly|무릉도장": true, "bossWeekly|스우": "", "bossWeekly|듄켈": "hard" }
  );
  for (const bad of [null, "x", [], 3]) assert.deepEqual(cleanEdits(bad, list), {});
});

test("edits go row by row over the kept picks: set back to the game = dropped, others untouched", () => {
  const kept = { "weekly|무릉도장": true, "bossWeekly|듄켈": "hard" };
  assert.deepEqual(withEdits(kept, { "bossWeekly|듄켈": "", "bossWeekly|스우": "" }, list), { "weekly|무릉도장": true, "bossWeekly|스우": "" });
  // Two saves at once on one account: one turns Monster Park off, the other changes only a boss. Each lands on what
  // the other left, so both stay.
  let shared = withEdits(undefined, { "daily|몬스터파크": false }, list);
  shared = withEdits(shared, {}, list);
  assert.deepEqual(shared, { "daily|몬스터파크": false });
});

test("the kept answer leaves out untouched listed bosses, and picks count the same on it", () => {
  const full: HomeworkState = {
    daily_contents: [],
    weekly_contents: [],
    boss_contents: [
      { content_name: "스우", difficulty: "extreme", cycle: "bossWeekly", registration_flag: "true", complete_flag: "true" },
      { content_name: "스우", difficulty: "hard", cycle: "bossWeekly", registration_flag: "false", complete_flag: "false" },
      { content_name: "듄켈", difficulty: "hard", cycle: "bossWeekly", registration_flag: "false", complete_flag: "false" },
      { content_name: "윌", difficulty: "hard", cycle: "bossWeekly", registration_flag: "false", complete_flag: "true" },
      { content_name: "시즌 보스 메이린", difficulty: "hard", cycle: "bossWeekly", registration_flag: "false", complete_flag: "false" },
    ],
  };
  const kept = keptState(full);
  assert.deepEqual(
    kept.boss_contents?.map((b) => `${b.content_name} ${b.difficulty}`),
    ["스우 extreme", "윌 hard", "시즌 보스 메이린 hard"]
  );
  const picks = { "bossWeekly|듄켈": "hard", "bossWeekly|윌": "hard", "bossWeekly|스우": "" };
  const items = (s: HomeworkState) => charHomework(applyPicks(s, picks)).bosses.items.map((i) => `${i.name} ${i.diff} ${i.done}`).sort();
  assert.deepEqual(items(kept), items(full));
  assert.deepEqual(taskList(kept).boss[1].rows.at(-1)?.name, "시즌 보스 메이린");
});

test("a pick neither the catalog nor today's answer lists is listed, so saving keeps it", () => {
  const picks = { "bossWeekly|새 보스": "hard", "weekly|[길드] 새 미션": true };
  const withPicks = taskList({ boss_contents: [], daily_contents: [], weekly_contents: [] }, picks);
  assert.deepEqual(withPicks.boss[1].rows.at(-1), { key: "bossWeekly|새 보스", name: "새 보스", diffs: [{ id: "hard", label: "하드" }], game: "" });
  assert.equal(withPicks.weekly[1].rows.at(-1)?.name, "새 미션");
  assert.deepEqual(withEdits({}, cleanEdits(picks, withPicks), withPicks), picks);
});

test("a picked difficulty the answer does not offer is added to its boss, so saving keeps it", () => {
  const onlyNormal: HomeworkState = { boss_contents: [{ content_name: "시즌 보스 메이린", difficulty: "normal", cycle: "bossWeekly", registration_flag: "true", complete_flag: "false" }] };
  const picks = { "bossWeekly|시즌 보스 메이린": "hard" };
  const withPick = taskList(onlyNormal, picks);
  assert.deepEqual(withPick.boss[1].rows.at(-1)?.diffs?.map((d) => d.id), ["normal", "hard"]);
  assert.deepEqual(withEdits(picks, cleanEdits({ "bossWeekly|듄켈": "hard" }, withPick), withPick), { ...picks, "bossWeekly|듄켈": "hard" });
});
