import assert from "node:assert/strict";
import { test } from "node:test";
import { PAGE_ROWS, readAllPages } from "./supabase-pages.ts";

/** A table of `total` numbered rows, served like `.range(from, to)`; `failAt` = the page start that errors. */
function table(total: number, failAt?: number) {
  const asked: [number, number][] = [];
  const fetchPage = async (from: number, to: number) => {
    asked.push([from, to]);
    if (from === failAt) return { data: null, error: { message: "down" } };
    const data: number[] = [];
    for (let i = from; i <= Math.min(to, total - 1); i++) data.push(i);
    return { data, error: null };
  };
  return { asked, fetchPage };
}

test("readAllPages: page after page until a short page, every row once", async () => {
  const t = table(2_500);
  const read = await readAllPages(t.fetchPage, { max: 50_000 });
  assert.deepEqual(t.asked, [[0, 999], [1000, 1999], [2000, 2999]]);
  assert.equal(read.error, null);
  assert.deepEqual(read.rows, Array.from({ length: 2_500 }, (_, i) => i));
  assert.equal(PAGE_ROWS, 1000);
});

test("readAllPages: a full last page asks once more; `max` caps the pages asked", async () => {
  const exact = table(2_000);
  assert.equal((await readAllPages(exact.fetchPage, { max: 50_000 })).rows?.length, 2_000);
  assert.equal(exact.asked.length, 3);
  const capped = table(10_000);
  const read = await readAllPages(capped.fetchPage, { max: 3_000 });
  assert.equal(capped.asked.length, 3);
  assert.equal(read.rows?.length, 3_000);
  const small = table(25);
  assert.deepEqual((await readAllPages(small.fetchPage, { pageSize: 10, max: 100 })).rows?.length, 25);
  assert.deepEqual(small.asked, [[0, 9], [10, 19], [20, 29]]);
});

test("readAllPages: an error on any page drops what was read and hands the error back; no data stops", async () => {
  const t = table(5_000, 2000);
  const read = await readAllPages(t.fetchPage, { max: 50_000 });
  assert.equal(read.rows, null);
  assert.deepEqual(read.error, { message: "down" });
  assert.equal(t.asked.length, 3);
  const empty = await readAllPages(async () => ({ data: null, error: null }), { max: 50_000 });
  assert.deepEqual(empty, { rows: [], error: null });
});
