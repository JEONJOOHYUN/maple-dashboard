import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanNumberText } from "../number-text.ts";
import { CLOCK_SLACK_MS, cleanDate, cleanDay, cleanPrices, cleanYear, heldOf, lastDayAt, mesoIsWhole, mesoOfText, overHeld, textOfMeso } from "./records.ts";

const TODAY = "2026-12-04";

test("a record is of a real day, not after today", () => {
  assert.equal(cleanDate("2026-12-04", TODAY), "2026-12-04");
  assert.equal(cleanDate("2026-11-30", TODAY), "2026-11-30");
  assert.equal(cleanDate("2026-12-05", TODAY), null);
  assert.equal(cleanDate("2026-11-31", TODAY), null);
  assert.equal(cleanDate("2019-12-31", TODAY), null);
  assert.equal(cleanDate("2026-1-1", TODAY), null);
  assert.equal(cleanDate(20261204, TODAY), null);
});

test("meso and shards are whole numbers inside the table's limits", () => {
  assert.deepEqual(cleanDay({ day: "2026-12-04", meso: 218_000_000, shards: 19 }, TODAY), { day: "2026-12-04", meso: 218_000_000, shards: 19 });
  assert.deepEqual(cleanDay({ day: "2026-12-04", meso: 0, shards: 0, extra: 1 }, TODAY), { day: "2026-12-04", meso: 0, shards: 0 });
  for (const bad of [{ meso: -1 }, { meso: 1.5 }, { meso: 1_000_000_000_001 }, { shards: 100_001 }, { shards: "19" }, { meso: NaN }, { day: "2026-12-05" }])
    assert.equal(cleanDay({ day: "2026-12-04", meso: 1, shards: 1, ...bad }, TODAY), null);
  assert.equal(cleanDay(null, TODAY), null);
  assert.equal(cleanDay("2026-12-04", TODAY), null);
});

test("prices: a number, or null to follow the site's", () => {
  assert.deepEqual(cleanPrices({ shardPrice: 5_500_000, wonPerEok: 2900 }), { shardPrice: 5_500_000, wonPerEok: 2900 });
  assert.deepEqual(cleanPrices({ shardPrice: null, wonPerEok: null }), { shardPrice: null, wonPerEok: null });
  assert.equal(cleanPrices({ shardPrice: 1_000_000_001, wonPerEok: 2900 }), null);
  assert.equal(cleanPrices({ shardPrice: 5_500_000, wonPerEok: 100_001 }), null);
  assert.equal(cleanPrices({ shardPrice: 5_500_000 }), null);
  assert.equal(cleanPrices({ shardPrice: 5.5, wonPerEok: 2900 }), null);
});

test("a year the page may ask for", () => {
  assert.equal(cleanYear(2026, 2026), 2026);
  assert.equal(cleanYear(2027, 2026), null);
  assert.equal(cleanYear(2019, 2026), null);
  assert.equal(cleanYear("2026", 2026), null);
});

test("the meso field reads 억 and the whole number as it is copied from the game", () => {
  assert.equal(mesoOfText("2.867"), 286_700_000);
  assert.equal(mesoOfText("286,700,000"), 286_700_000);
  assert.equal(mesoOfText("286712345"), 286_712_345);
  assert.equal(mesoOfText("10000"), 1_000_000_000_000);
  assert.equal(mesoOfText("10001"), 10_001);
  assert.equal(mesoOfText("9999.5"), 999_950_000_000);
  assert.equal(mesoOfText(""), 0);
  assert.equal(mesoIsWhole("286,700,000"), true);
  assert.equal(mesoIsWhole("2867"), false);
});

test("a kept meso comes back as the text that reads the same", () => {
  for (const meso of [0, 99, 5_432, 10_000, 10_001, 180_000_000, 286_700_000, 286_712_345, 999_999_999_999, 1_000_000_000_000]) assert.equal(mesoOfText(textOfMeso(meso)), meso, String(meso));
  assert.equal(textOfMeso(286_700_000), "2.867");
  assert.equal(textOfMeso(286_712_345), "286712345");
  assert.equal(textOfMeso(200_000_000), "2");
});

test("what the two fields hold, and when it is too much", () => {
  assert.deepEqual(heldOf("1.8", "20"), { meso: 180_000_000, shards: 20, over: false, overMeso: false, overShards: false });
  assert.equal(heldOf("10000.1", "0").over, true);
  assert.equal(heldOf("1", "100,001").over, true);
  // Which field is over, for the field the save button sends the focus to.
  assert.deepEqual([heldOf("10000.1", "0").overMeso, heldOf("10000.1", "0").overShards], [true, false]);
  assert.deepEqual([heldOf("1", "100,001").overMeso, heldOf("1", "100,001").overShards], [false, true]);
  // A hunt added to the day: the limits are on the sum (a record holds 1조 and 10만 pieces at most).
  assert.deepEqual(overHeld(600_000_000_000 + 400_000_000_000, 50_000 + 50_000), { overMeso: false, overShards: false });
  assert.deepEqual(overHeld(600_000_000_000 + 400_000_000_001, 50_000 + 50_001), { overMeso: true, overShards: true });
});

test("a whole number above what a record holds is told as too much, not cut short", () => {
  // The field keeps fifteen characters (components/income/parts.tsx): 1조 is thirteen digits.
  const typed = (text: string) => cleanNumberText(text, true, 15);
  assert.deepEqual(heldOf(typed("1,000,000,000,000"), "0"), { meso: 1_000_000_000_000, shards: 0, over: false, overMeso: false, overShards: false });
  assert.equal(heldOf(typed("1,000,000,000,001"), "0").over, true);
  assert.equal(heldOf(typed("99,999,999,999,999,999,999"), "0").over, true);
});

test("a browser clock a few minutes ahead may record the new day; a day further on is refused", () => {
  const midnight = Date.parse("2026-12-05T00:00:00+09:00");
  // Mid-day on the server: today only.
  assert.equal(lastDayAt(midnight - 12 * 3_600_000), "2026-12-04");
  // Five minutes before the server's midnight the page may already be on the 5th.
  const late = lastDayAt(midnight - 5 * 60_000);
  assert.equal(late, "2026-12-05");
  assert.equal(cleanDate("2026-12-05", late), "2026-12-05");
  assert.equal(cleanDate("2026-12-06", late), null);
  // Further from midnight than the slack: still today only.
  assert.equal(lastDayAt(midnight - CLOCK_SLACK_MS - 1), "2026-12-04");
});
