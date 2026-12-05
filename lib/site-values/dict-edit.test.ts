import assert from "node:assert/strict";
import { test } from "node:test";
import { dictKey, dictName, newDictName, spacedName } from "./dict-edit.ts";

test("a new dictionary name: trimmed, one space between words, as the server will take it", () => {
  assert.deepEqual(newDictName("  에테르넬   메이지슈즈 "), { name: "에테르넬 메이지슈즈" });
  // What the page offers to add is exactly what the server's key check lets through.
  const added = newDictName(" 아케인셰이드  메이지햇");
  assert.ok("name" in added);
  assert.equal(dictName(dictKey(added.name)), added.name);
});

test("a new dictionary name: what cannot be one is said, not dropped later by the server", () => {
  assert.deepEqual(newDictName("   "), { bad: "empty" });
  assert.deepEqual(newDictName("에테르넬\t메이지슈즈"), { bad: "control" });
  assert.deepEqual(newDictName("에테르넬\n메이지슈즈"), { bad: "control" });
  assert.deepEqual(newDictName("가".repeat(61)), { bad: "long" });
  // Spaces that collapse bring a long-looking name back under the limit.
  assert.deepEqual(newDictName(`${"가".repeat(30)}     ${"나".repeat(29)}`), { name: `${"가".repeat(30)} ${"나".repeat(29)}` });
  for (const name of ["__proto__", "constructor", "prototype"]) assert.deepEqual(newDictName(name), { bad: "reserved" }, name);
});

test("an existing row is found whatever the spacing of the typed name", () => {
  assert.equal(spacedName(" 에테르넬  메이지슈즈 "), spacedName("에테르넬 메이지슈즈"));
  assert.notEqual(spacedName("에테르넬메이지슈즈"), spacedName("에테르넬 메이지슈즈"));
});

test("the server's key check refuses the names a visitor's report refuses", () => {
  for (const name of ["__proto__", "constructor", "prototype", " 앞 공백", "탭\t", ""]) assert.equal(dictName(dictKey(name)), null, JSON.stringify(name));
  assert.equal(dictName(dictKey("에테르넬 메이지슈즈")), "에테르넬 메이지슈즈");
  assert.equal(dictName("extra|에테르넬 메이지슈즈"), null);
});
