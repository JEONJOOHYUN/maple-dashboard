import { test } from "node:test";
import assert from "node:assert/strict";
import { evenMemberShare, memberShare } from "../boss-split/boss-split-math.ts";
import { PINNED_DONE, bossRows, cellLoot, doneOrder, cellsOf, monthEnd, dropShare, splitKeys, splitOf, lastWeekDate, lastWeekOr, monthlyThisWeek, type SchedulerState, crystalPrice, markKey, materialValue, partyFor, priceOf, rewardOf, share, untilReset, weekId, weekStart, withParty } from "./calc.ts";
import { BOXES, CRYSTAL, DROPS, ITEMS, MATERIALS, maxParty } from "./data.ts";

const kst = (iso: string) => Date.parse(`${iso}+09:00`);

test("the boss week starts on Thursday 00:00 KST", () => {
  // 2026-11-25 is a Wednesday, 11-26 a Thursday.
  assert.equal(weekId(kst("2026-11-25T23:59:00")), "2026-11-19");
  assert.equal(weekId(kst("2026-11-26T00:00:00")), "2026-11-26");
  assert.equal(weekStart(kst("2026-11-26T00:00:00")), kst("2026-11-26T00:00:00"));
  assert.deepEqual(untilReset(kst("2026-11-23T15:40:00")), { days: 2, hours: 8 });
  assert.deepEqual(untilReset(kst("2026-11-25T23:30:00")), { days: 0, hours: 0 });
});

test("scheduler rows: cleared or registered weekly and monthly bosses, in the scheduler's order", () => {
  const rows = bossRows({
    boss_contents: [
      { content_name: "자쿰", difficulty: "easy", cycle: "bossDaily", registration_flag: "true", complete_flag: "true", list_order_no: 1 },
      { content_name: "카링", difficulty: "hard", cycle: "bossWeekly", registration_flag: "true", complete_flag: "false", list_order_no: 30 },
      { content_name: "스우", difficulty: "extreme", cycle: "bossWeekly", registration_flag: "false", complete_flag: "true", list_order_no: 10 },
      { content_name: "윌", difficulty: "hard", cycle: "bossWeekly", registration_flag: "false", complete_flag: "false", list_order_no: 12 },
      { content_name: "검은 마법사", difficulty: "hard", cycle: "bossMonthly", registration_flag: "true", complete_flag: "true", list_order_no: 20 },
    ],
  });
  assert.deepEqual(
    rows.map((r) => [r.key, r.done, r.monthly]),
    [
      ["스우|익스트림", true, false],
      ["검은 마법사|하드", true, true],
      ["카링|하드", false, false],
    ]
  );
  assert.deepEqual(bossRows(null), []);
});

test("crystal prices of the confirmed screen and the missing ones", () => {
  assert.equal(crystalPrice("카링|하드"), 1_560_000_000);
  assert.equal(crystalPrice("림보|하드"), 2_385_000_000);
  // In-game shop list (2026-11-24): the gaps of the notices, and two rows the game has the other way round.
  assert.equal(crystalPrice("림보|익스트림"), 7_500_000_000);
  assert.equal(crystalPrice("발드릭스|익스트림"), 9_600_000_000);
  assert.equal(crystalPrice("벨로나|하드"), 2_950_000_000);
  assert.equal(crystalPrice("유피테르|하드"), 5_387_000_000);
  assert.equal(crystalPrice("카링|익스트림"), 4_845_000_000);
  assert.equal(crystalPrice("시즌 보스 메이린|노멀"), null);
  assert.equal(crystalPrice("핑크빈|카오스"), 1_320_000);
  assert.equal(crystalPrice("반 레온|하드"), 1_070_000);
  assert.equal(share(1_560_000_000, 3), 520_000_000);
  assert.equal(share(100_000_000, 3), 33_333_333);
});

test("party: set per difficulty, carried to the boss's other difficulties, solo when never set, capped", () => {
  let store = {};
  assert.equal(partyFor(store, "o1", "카링", "하드"), 1);
  store = withParty(store, "o1", "카링", "하드", 3);
  assert.equal(partyFor(store, "o1", "카링", "하드"), 3);
  assert.equal(partyFor(store, "o1", "카링", "익스트림"), 3, "last value of the boss");
  assert.equal(partyFor(store, "o2", "카링", "하드"), 1, "another character");
  store = withParty(store, "o1", "림보", "노멀", 6);
  assert.equal(partyFor(store, "o1", "림보", "노멀"), maxParty("림보"));
  assert.equal(maxParty("림보"), 3);
  assert.equal(maxParty("스우"), 6);
});

test("rewards: a box counts what came out, single items when checked, personal materials when switched on, drops split by party", () => {
  const key = "림보|하드";
  const marks = {
    [markKey("o1", key, "ring")]: "rr4",
    [markKey("o1", key, "pitch")]: "dream",
    [markKey("o1", key, "eter")]: true,
    [markKey("o1", key, "soul")]: "nope",
  } as const;
  const cells = cellsOf("o1", key, { ...marks });
  assert.deepEqual(cells.map((c) => c.kind), ["box", "item", "box", "item", "item", "item"]);
  const expected = priceOf("rr4", {}) + priceOf("dream", {}) + priceOf("eterDesire", {});
  assert.equal(rewardOf(cells, key, {}, false, 3), evenMemberShare(expected, 1, 3));
  // 결정 2개 = 상자 0.2개 (15억 → 3억)
  assert.equal(materialValue(key, {}), 300_000_000);
  // Drops are shared like the split calculator, added up first; the personal material is not split and pays no fee.
  const three = cellsOf("o1", key, { ...marks }, 3);
  assert.equal(rewardOf(three, key, {}, true, 5), evenMemberShare(expected, 3, 5) + 300_000_000);
  // A price the user set wins.
  assert.equal(rewardOf(cells, key, { rr4: 400_000 }, false, 3), evenMemberShare(expected - priceOf("rr4", {}) + 4_000_000_000, 1, 3));
  // A box answer that is not one of its options counts nothing.
  const wrong = cellsOf("o1", key, { [markKey("o1", key, "ring")]: "pain" })[0];
  assert.ok(wrong.kind === "box" && wrong.got === null);
});

test("rewards: each drop shared its own way — alone, fewer than the party, a set percent", () => {
  const key = "림보|하드";
  const ring = markKey("o1", key, "ring");
  const eter = markKey("o1", key, "eter");
  const base = { [ring]: "rr4", [eter]: true } as Record<string, string | true | number>;
  const ringP = priceOf("rr4", {});
  const eterP = priceOf("eterDesire", {});
  // Nothing set: the whole party evenly.
  const even = cellsOf("o1", key, base, 3);
  assert.deepEqual(even[0].kind === "box" && even[0].split, { n: 3, cut: null });
  // The ring taken alone, the rest of the party evenly.
  const alone = cellsOf("o1", key, { ...base, [splitKeys(ring).n]: 1 }, 3);
  assert.equal(rewardOf(alone, key, {}, false, 3), evenMemberShare(ringP, 1, 3) + evenMemberShare(eterP, 3, 3));
  // Two of the three share the ring, this one with 70 %.
  const seventy = cellsOf("o1", key, { ...base, [splitKeys(ring).n]: 2, [splitKeys(ring).cut]: 70 }, 3);
  assert.equal(rewardOf(seventy, key, {}, false, 3), memberShare(ringP, 2, 3, 70) + evenMemberShare(eterP, 3, 3));
  // Never more people than the party (a smaller party set later).
  assert.deepEqual(splitOf({ [splitKeys(ring).n]: 5 }, ring, 2), { n: 2, cut: null });
  assert.equal(dropShare(ringP, { n: 2, cut: null }, 3), evenMemberShare(ringP, 2, 3));
});

test("defaults the user gave and the ones read from the expected-value calculator", () => {
  assert.equal(ITEMS.rr4.price, 330_000);
  assert.equal(ITEMS.ct4.price, 230_000);
  assert.equal(ITEMS.legacy.price, 6_700_000);
  assert.equal(ITEMS.dream.price, 340_000);
  assert.equal(ITEMS.sin.price, 35_000_000);
  assert.equal(ITEMS.eterDesire.price, 150_000);
  assert.equal(ITEMS.eterBeast.price, 1_000);
  assert.deepEqual(BOXES.ringLife.opts, ["rr4", "ct4", "lifeStone"]);
});

test("every boss · difficulty in the tables has a crystal price, and every material points at a box", () => {
  for (const key of Object.keys(DROPS)) assert.ok(key in CRYSTAL, key);
  for (const [key, m] of Object.entries(MATERIALS)) {
    assert.ok(key in CRYSTAL, key);
    assert.equal(ITEMS[m.box].cat, "eter");
  }
});

test("a boss cleared at one difficulty is not also left at another", () => {
  const rows = bossRows({
    boss_contents: [
      { content_name: "스우", difficulty: "normal", cycle: "bossWeekly", registration_flag: "true", complete_flag: "false", list_order_no: 1 },
      { content_name: "스우", difficulty: "hard", cycle: "bossWeekly", registration_flag: "false", complete_flag: "true", list_order_no: 1 },
      { content_name: "윌", difficulty: "hard", cycle: "bossWeekly", registration_flag: "true", complete_flag: "false", list_order_no: 2 },
    ],
  });
  assert.deepEqual(rows.map((r) => [r.key, r.done]), [["스우|하드", true], ["윌|하드", false]]);
});

test("a monthly clear counts only in the week it was made", () => {
  const cleared = { boss_contents: [{ content_name: "검은 마법사", difficulty: "hard", cycle: "bossMonthly", registration_flag: "true", complete_flag: "true" }] };
  const notYet = { boss_contents: [{ content_name: "검은 마법사", difficulty: "hard", cycle: "bossMonthly", registration_flag: "true", complete_flag: "false" }] };
  const mid = kst("2026-11-23T12:00:00"); // week of 11-19, the month began before it
  assert.equal(lastWeekDate(mid), "2026-11-18");
  assert.equal(monthlyThisWeek("검은 마법사", cleared, mid), false, "cleared last week");
  assert.equal(monthlyThisWeek("검은 마법사", notYet, mid), true, "cleared this week");
  assert.equal(monthlyThisWeek("검은 마법사", undefined, mid), null, "not known yet");
  // 2026-12-01 (Tue) is in the week of 11-26: the month began this week, so every clear is this week's.
  assert.equal(monthlyThisWeek("검은 마법사", cleared, kst("2026-12-01T12:00:00")), true);
});

test("early on Thursday last week's last day is not ready: the day before stands in", async () => {
  const cleared = { boss_contents: [{ content_name: "검은 마법사", difficulty: "hard", cycle: "bossMonthly", registration_flag: "true", complete_flag: "true" }] };
  const notYet = { boss_contents: [{ content_name: "검은 마법사", difficulty: "hard", cycle: "bossMonthly", registration_flag: "true", complete_flag: "false" }] };
  const thu = kst("2026-11-26T00:30:00");
  const asked: string[] = [];
  const notReady = new Error("busy");
  const read = (answers: Record<string, SchedulerState>) => async (day: string): Promise<SchedulerState> => {
    asked.push(day);
    if (!(day in answers)) throw notReady;
    return answers[day];
  };
  const tue = await lastWeekOr("2026-11-25", read({ "2026-11-24": cleared }), (e) => e === notReady);
  assert.deepEqual(asked, ["2026-11-25", "2026-11-24"]);
  assert.equal(tue.asOf, "2026-11-24");
  // Cleared by Tuesday: certainly before this week. Not by Tuesday: maybe on Wednesday — not known yet (no money shown).
  assert.equal(monthlyThisWeek("검은 마법사", tue, thu), false);
  assert.equal(monthlyThisWeek("검은 마법사", await lastWeekOr("2026-11-25", read({ "2026-11-24": notYet }), (e) => e === notReady), thu), null);
  // Ready: as before, nothing marked.
  assert.equal((await lastWeekOr("2026-11-25", read({ "2026-11-25": notYet }), (e) => e === notReady)).asOf, undefined);
  // Last week's last day is the 1st (2027-09-01): the day before is last month's, its clear says nothing about this month.
  const sep = kst("2027-09-02T00:30:00");
  assert.equal(lastWeekDate(sep), "2027-09-01");
  assert.equal(monthlyThisWeek("검은 마법사", { ...cleared, asOf: "2027-08-31" }, sep), null);
  // Another failure is not covered for.
  await assert.rejects(lastWeekOr("2026-11-25", async () => Promise.reject(new Error("badKey")), (e) => e === notReady), /badKey/);
});

test("loot of a cell: the item taken and this character's share; nothing when nothing was taken", () => {
  const key = "카링|하드";
  const ring = markKey("o1", key, "ring");
  const cells = cellsOf("o1", key, { [ring]: "rr4", [splitKeys(ring).n]: 2, [markKey("o1", key, "stone")]: true }, 3);
  assert.deepEqual(cellLoot(cells[0], {}, 3), { id: "rr4", n: 2, share: evenMemberShare(priceOf("rr4", {}), 2, 3) });
  assert.deepEqual(cellLoot(cells[1], {}, 3), { id: "faithStone", n: 3, share: evenMemberShare(priceOf("faithStone", {}), 3, 3) });
  assert.equal(cellLoot(cells[2], {}, 3), null);
});

test("a monthly clear's week is the same all through a KST day (the page works it out once a day)", () => {
  const cleared = { boss_contents: [{ content_name: "검은 마법사", difficulty: "hard", cycle: "bossMonthly", registration_flag: "true", complete_flag: "true" }] };
  for (const day of ["2026-11-23", "2026-11-25", "2026-11-26", "2026-12-01", "2027-09-01", "2027-09-02"]) {
    const start = kst(`${day}T00:00:00`);
    for (const at of [start, kst(`${day}T00:30:00`), kst(`${day}T12:00:00`), kst(`${day}T23:59:59`)])
      for (const prev of [undefined, cleared, { boss_contents: [] }]) assert.equal(monthlyThisWeek("검은 마법사", prev, at), monthlyThisWeek("검은 마법사", prev, start), `${day} ${at}`);
  }
});

test("month end in KST, leap years and the last hours of a month", () => {
  assert.deepEqual(monthEnd(Date.parse("2026-12-02T03:00:00Z")), { month: 12, day: 31 });
  assert.deepEqual(monthEnd(Date.parse("2028-02-10T03:00:00Z")), { month: 2, day: 29 });
  // 2026-11-30 16:00 UTC = 12-01 01:00 KST.
  assert.deepEqual(monthEnd(Date.parse("2026-11-30T16:00:00Z")), { month: 12, day: 31 });
});

test("cleared bosses: extreme Black Mage always first (even cleared in an earlier week), then this week's, then earlier ones", () => {
  const r = (key: string, earlier = false) => ({ key, earlier });
  const rows = [r("스우|하드"), r("검은 마법사|하드", true), r("카링|노멀"), r("검은 마법사|익스트림", true), r("림보|노멀")];
  assert.deepEqual(doneOrder(rows).map((x) => x.key), ["검은 마법사|익스트림", "스우|하드", "카링|노멀", "림보|노멀", "검은 마법사|하드"]);
  assert.deepEqual(doneOrder([r("림보|노멀"), r("검은 마법사|익스트림")]).map((x) => x.key), ["검은 마법사|익스트림", "림보|노멀"]);
  assert.equal(PINNED_DONE, "검은 마법사|익스트림");
});
