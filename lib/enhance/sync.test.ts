import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "./client.ts";
import { addDays, kstDate } from "../kst.ts";
import { HistorySync, pastKept, type Source, type SyncSnap } from "./sync.ts";

type Row = { t: number; who: string; item: string };

// IndexedDB is not there in node: the store keeps the days in memory, as in a private window.
function finished(sync: HistorySync<Row>): Promise<SyncSnap<Row>> {
  return new Promise((resolve) => {
    const check = () => {
      const snap = sync.getSnapshot();
      if (snap.status === "done" || snap.status === "error") {
        off();
        resolve(snap);
      }
    };
    const off = sync.subscribe(check);
  });
}

/** A source that answers "wrong value" for the days `refuse` picks, and asks are counted per day. */
function source(refuse: (date: string) => boolean) {
  const asked: string[] = [];
  const src: Source<Row> = {
    tag: "t",
    fetchDay: async (_api, date) => {
      asked.push(date);
      await new Promise((resolve) => setTimeout(resolve, 1));
      if (refuse(date)) throw new ApiError("param", "OPENAPI00004");
      return [];
    },
  };
  return { src, asked };
}

test("the edge of what NEXON keeps: about two years back, not a recent day", () => {
  const now = Date.parse("2026-12-06T12:00:00+09:00");
  const today = kstDate(now);
  assert.equal(pastKept(addDays(today, -729), now), true);
  assert.equal(pastKept(addDays(today, -725), now), true);
  assert.equal(pastKept(addDays(today, -700), now), false);
  assert.equal(pastKept(addDays(today, -1), now), false);
  assert.equal(pastKept(today, now), false);
});

test("a wrong-value answer for a recent day is an error, and the day is asked again next time", async () => {
  const today = kstDate(Date.now());
  const bad = addDays(today, -2);
  let refusing = true;
  const { src, asked } = source((date) => refusing && date === bad);
  const sync = new HistorySync<Row>("k-recent", "acc-recent", [src], () => false);
  const first = finished(sync);
  sync.load(addDays(today, -5), today);
  const snap = await first;
  assert.deepEqual([snap.status, snap.error], ["error", "param"]);
  assert.ok(snap.done < snap.total, "the refused day is not counted as fetched");

  // NEXON answers again: only the days not saved yet are asked, the refused one among them.
  refusing = false;
  asked.length = 0;
  const second = finished(sync);
  sync.load(addDays(today, -5), today);
  const again = await second;
  assert.deepEqual([again.status, again.error, again.done], ["done", null, again.total]);
  assert.ok(asked.includes(bad), `asked ${asked.join(",")}`);
});

test("a wrong-value answer near two years back is the edge: older days count as empty", async () => {
  const today = kstDate(Date.now());
  const edge = addDays(today, -727);
  const { src } = source((date) => date <= edge);
  const sync = new HistorySync<Row>("k-edge", "acc-edge", [src], () => false);
  const done = finished(sync);
  sync.load(addDays(today, -729), addDays(today, -720));
  const snap = await done;
  assert.deepEqual([snap.status, snap.error, snap.done], ["done", null, snap.total]);
});
