import assert from "node:assert/strict";
import { test } from "node:test";
import { isRecord } from "./utils.ts";

test("isRecord: a plain object only (the same test lib/enhance/stored.ts, lib/mvp/saved.ts and lib/revenue/settings.ts each had)", () => {
  const old = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);
  const cases: unknown[] = [{}, { a: 1 }, Object.create(null), new Date(0), new Map(), [], [1], null, undefined, 0, 1, "", "x", true, () => 1, Symbol("s")];
  for (const v of cases) assert.equal(isRecord(v), old(v), String(typeof v));
  assert.equal(isRecord({}), true);
  assert.equal(isRecord([]), false);
  assert.equal(isRecord(null), false);
});
