import { test } from "node:test";
import assert from "node:assert/strict";
import { monthCells } from "../days.ts";
import { bestDays, bossOf, cumulative, dayHunt, dayTable, huntMeso, huntOf, huntParts, huntWeeks, keepsItsPrices, monthLast, pricesInForce, pricesOfDay, rangeSum, recordAt, shardMeso, totalOf, weekOf, wonOf, yearMonths, type BossSum, type HuntDay } from "./calc.ts";

const day = (d: string, meso: number, shards: number, over: Partial<HuntDay> = {}): HuntDay => ({ day: d, meso, shards, shardPrice: 5_500_000, fee: 3, wonPerEok: 2900, ...over });

test("a day's hunting = meso + shards after the 3% fee, won rounded down", () => {
  const d = day("2026-11-25", 218_000_000, 19);
  // 19 × 5,500,000 × 0.97 = 101,365,000
  assert.equal(shardMeso(d), 101_365_000);
  assert.equal(huntMeso(d), 319_365_000);
  // 3.19365억 × 2,900 = 9,261.585 → 9,261
  assert.equal(wonOf(huntMeso(d), d.wonPerEok), 9261);
});

test("shards round down once, on the whole sale", () => {
  // 3 × 333 × 0.97 = 969.03
  assert.equal(shardMeso({ shards: 3, shardPrice: 333, fee: 3 }), 969);
  assert.equal(shardMeso({ shards: 0, shardPrice: 5_500_000, fee: 3 }), 0);
  // The largest record the table takes stays exact.
  assert.equal(shardMeso({ shards: 100_000, shardPrice: 999_999_999, fee: 3 }), 96_999_999_903_000);
});

test("won has no float error at the limits", () => {
  assert.equal(wonOf(1_000_000_000_000, 100_000), 1_000_000_000);
  assert.equal(wonOf(99_999_999, 2900), 2899);
  assert.equal(wonOf(100_000_000, 2900), 2900);
  assert.equal(wonOf(0, 2900), 0);
});

test("the two lines of a day add up to its number, in won too", () => {
  for (const d of [day("2026-11-25", 218_000_000, 19), day("2026-11-24", 192_345_678, 18, { wonPerEok: 1433 }), day("2026-11-23", 1, 1)]) {
    const p = huntParts(d);
    assert.equal(p.shard.meso + p.meso.meso, huntMeso(d));
    assert.equal(p.shard.won + p.meso.won, wonOf(huntMeso(d), d.wonPerEok));
  }
});

test("a record keeps the prices of its day", () => {
  const before = day("2026-11-01", 100_000_000, 10, { shardPrice: 5_000_000, wonPerEok: 3000 });
  const after = day("2026-11-02", 100_000_000, 10, { shardPrice: 6_000_000, wonPerEok: 2000 });
  assert.equal(huntMeso(before), 148_500_000);
  assert.equal(huntMeso(after), 158_200_000);
  assert.equal(huntOf({ ...dayTable([before, after], []).get("2026-11-01")! }).won, 4455);
  assert.equal(huntOf({ ...dayTable([before, after], []).get("2026-11-02")! }).won, 3164);
});

const hunt = [day("2026-11-19", 198_000_000, 18), day("2026-11-20", 280_000_000, 19), day("2026-11-24", 192_000_000, 18), day("2026-11-12", 231_000_000, 20)];
const boss: BossSum[] = [
  { day: "2026-11-19", wonPerEok: 2900, crystal: 1_820_000_000, loot: 150_000_000 },
  { day: "2026-11-20", wonPerEok: 2900, crystal: 960_000_000, loot: 1_500_000_000 },
  { day: "2026-11-13", wonPerEok: 2900, crystal: 820_000_000, loot: 700_000_000 },
  // The same day at another rate (the member changed it in between): added to the day.
  { day: "2026-11-20", wonPerEok: 3000, crystal: 100_000_000, loot: 0 },
];

test("전체 adds hunting and bosses, 사냥 and 보스 show one side", () => {
  const p = dayTable(hunt, boss).get("2026-11-20")!;
  assert.equal(huntOf(p).meso, 280_000_000 + 101_365_000);
  assert.equal(bossOf(p).meso, 960_000_000 + 1_500_000_000 + 100_000_000);
  assert.equal(totalOf(p, "all").meso, huntOf(p).meso + bossOf(p).meso);
  assert.equal(totalOf(p, "hunt").meso, huntOf(p).meso);
  assert.equal(totalOf(p, "boss").won, wonOf(2_460_000_000, 2900) + 3000);
  // A boss-only day has no hunting lines.
  assert.deepEqual(huntOf(dayTable(hunt, boss).get("2026-11-13")!), { meso: 0, won: 0 });
});

test("a game week runs Thursday to Wednesday", () => {
  assert.equal(weekOf("2026-11-19"), "2026-11-19");
  assert.equal(weekOf("2026-11-25"), "2026-11-19");
  assert.equal(weekOf("2026-11-18"), "2026-11-12");
  assert.equal(weekOf("2026-11-26"), "2026-11-26");
  const weeks = huntWeeks(hunt);
  assert.deepEqual(weeks.map((w) => [w.week, w.days.map((d) => d.day)]), [
    ["2026-11-19", ["2026-11-24", "2026-11-20", "2026-11-19"]],
    ["2026-11-12", ["2026-11-12"]],
  ]);
  assert.equal(weeks[0].total.meso, 198_000_000 + 280_000_000 + 192_000_000 + shardMeso({ shards: 55, shardPrice: 5_500_000, fee: 3 }));
});

test("the calendar starts its weeks on Sunday", () => {
  // November 2026 begins on a Sunday and has 30 days: five whole rows.
  const nov = monthCells("2026-11");
  assert.equal(nov.length, 35);
  assert.equal(nov[0], "2026-11-01");
  assert.equal(nov[29], "2026-11-30");
  assert.equal(nov[30], null);
  // December 2026 begins on a Tuesday.
  const dec = monthCells("2026-12");
  assert.deepEqual(dec.slice(0, 3), [null, null, "2026-12-01"]);
  assert.equal(dec.length % 7, 0);
  assert.equal(monthLast("2028-02"), "2028-02-29");
});

test("sums, best days and the running total", () => {
  const table = dayTable(hunt, boss);
  const week = rangeSum(table, hunt, "2026-11-19", "2026-11-25");
  assert.equal(week.huntDays, 3);
  assert.equal(huntOf(week.parts).meso, huntWeeks(hunt)[0].total.meso);
  assert.equal(bossOf(week.parts).meso, 1_820_000_000 + 150_000_000 + 960_000_000 + 1_500_000_000 + 100_000_000);

  assert.deepEqual(bestDays(table, "hunt", "2026-11-01", "2026-11-30", "meso").map((b) => b.day), ["2026-11-20", "2026-11-12", "2026-11-19"]);
  assert.deepEqual(bestDays(table, "boss", "2026-11-01", "2026-11-30", "won").map((b) => b.day), ["2026-11-20", "2026-11-19", "2026-11-13"]);
  assert.deepEqual(bestDays(table, "all", "2026-11-21", "2026-11-30", "won").map((b) => b.day), ["2026-11-24"]);

  const line = cumulative(hunt, "2026-11-25", 10, "meso");
  assert.equal(line.length, 10);
  assert.equal(line[0].day, "2026-11-16");
  assert.equal(line[2].value, 0);
  assert.equal(line[9].value, huntWeeks(hunt)[0].total.meso);

  const months = yearMonths(table, 2026);
  assert.equal(months.length, 12);
  assert.equal(months[9].parts, null);
  assert.equal(huntOf(months[10].parts!).meso, hunt.reduce((a, d) => a + huntMeso(d), 0));
});

test("a kept past day keeps its own prices; today and a new day take those in force", () => {
  const now = { shardPrice: 6_000_000, fee: 3, wonPerEok: 3000 };
  const kept = day("2026-12-01", 100_000_000, 5, { shardPrice: 5_000_000, fee: 5, wonPerEok: 2500 });
  // Corrected or added to on a later day: the day keeps what it was made with.
  assert.deepEqual(pricesOfDay("2026-12-01", "2026-12-05", kept, now), { shardPrice: 5_000_000, fee: 5, wonPerEok: 2500 });
  // Today follows the prices in force, kept or not.
  assert.deepEqual(pricesOfDay("2026-12-05", "2026-12-05", kept, now), now);
  assert.deepEqual(pricesOfDay("2026-12-05", "2026-12-05", null, now), now);
  // A past day with nothing kept yet is new: the prices in force.
  assert.deepEqual(pricesOfDay("2026-12-01", "2026-12-05", undefined, now), now);
});

test("today's record corrected after a price change: the record panel and the list give one amount", () => {
  const today = "2026-12-05";
  // Recorded this morning at 5,500,000 a shard and 2,900 won for 1억; the member then set new prices.
  const kept = day(today, 200_000_000, 10);
  const now = pricesInForce({ shardPrice: 6_000_000, wonPerEok: 3200 });
  const held = { meso: 250_000_000, shards: 12 };
  // Both places preview through recordAt and save with keepsItsPrices: today is saved at the prices in force.
  const panel = recordAt(today, today, held, kept, now);
  const list = recordAt(kept.day, today, held, kept, now);
  assert.deepEqual(list, panel);
  assert.equal(keepsItsPrices(kept.day, today), false);
  assert.deepEqual(panel.prices, { shardPrice: 6_000_000, fee: 3, wonPerEok: 3200 });
  // 2.5억 + 12 × 6,000,000 × 0.97 = 319,840,000 meso; × 3,200 won = 10,234.88 → 10,234
  assert.deepEqual(panel.money, { meso: 319_840_000, won: 10_234 });
  // The day's own old prices would give another number (what the list used to show and save).
  assert.notDeepEqual(dayHunt({ ...kept, ...held }), panel.money);
  // A past day still keeps its own prices in both.
  const past = day("2026-12-01", 200_000_000, 10);
  assert.equal(keepsItsPrices(past.day, today), true);
  assert.deepEqual(recordAt(past.day, today, held, past, now).money, dayHunt({ ...past, ...held }));
});
