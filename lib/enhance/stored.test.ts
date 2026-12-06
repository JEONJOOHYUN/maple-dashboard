import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStored } from "../use-stored.ts";
import { isConnectedOrNull, isDateRange, isDiscount, isItemOverrides, isSavedKeys, isStringOrNull, isTextRecord, isWorldGroups, oneOf } from "./stored.ts";

const NO_OVERRIDES = { levels: {}, spares: {} };

test("stored values: a broken one falls back to the default, a good one is read as it is", () => {
  // The ones that failed the page on every visit.
  assert.equal(parseStored('{"levels":{}}', NO_OVERRIDES, isItemOverrides), NO_OVERRIDES);
  assert.deepEqual(parseStored("{}", [], isSavedKeys), []);
  assert.deepEqual(parseStored('"event"', ["event"], isWorldGroups), ["event"]);
  assert.equal(parseStored("null", NO_OVERRIDES, isItemOverrides), NO_OVERRIDES);
  assert.equal(parseStored("not json", NO_OVERRIDES, isItemOverrides), NO_OVERRIDES);
  assert.equal(parseStored(null, NO_OVERRIDES, isItemOverrides), NO_OVERRIDES);

  const mine = { levels: { "처음 보는 장비": 160 }, spares: { "처음 보는 장비": 3 } };
  assert.deepEqual(parseStored(JSON.stringify(mine), NO_OVERRIDES, isItemOverrides), mine);
  assert.equal(parseStored(JSON.stringify({ levels: { a: "160" }, spares: {} }), NO_OVERRIDES, isItemOverrides), NO_OVERRIDES);
  // Without a check, what is stored is taken as it is (every other caller of useStored).
  assert.deepEqual(parseStored('{"levels":{}}', NO_OVERRIDES), { levels: {} });
});

test("stored values: the shape of each key 강화 기록 keeps", () => {
  const keys = [{ key: "k", account: "a" }, { key: "k2", account: "b", name: "캐릭터" }];
  assert.ok(isSavedKeys(keys));
  assert.ok(!isSavedKeys([{ key: "k" }]));
  assert.ok(!isSavedKeys([{ key: "k", account: "a", name: 3 }]));
  assert.ok(isConnectedOrNull(null) && isConnectedOrNull(keys[0]) && !isConnectedOrNull({}) && !isConnectedOrNull([]));
  assert.ok(isStringOrNull(null) && isStringOrNull("m12") && !isStringOrNull(12));
  assert.ok(isWorldGroups([]) && isWorldGroups(["regular", "event"]) && !isWorldGroups(["moon"]) && !isWorldGroups({}));
  assert.ok(isDateRange({ from: "", to: "2026-12-01" }) && !isDateRange({ from: "" }));
  assert.ok(isDiscount({ mvp: "gold", pcRoom: false }) && !isDiscount({ mvp: "ruby", pcRoom: false }) && !isDiscount({ mvp: "gold" }));
  assert.ok(isTextRecord({}) && isTextRecord({ prime: "1.5" }) && !isTextRecord({ prime: 1.5 }) && !isTextRecord(["1"]));
  const isKind = oneOf(["starforce", "potential"] as const);
  assert.ok(isKind("potential") && !isKind("cube") && !isKind(null));
});
