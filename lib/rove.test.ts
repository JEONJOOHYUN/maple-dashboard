import assert from "node:assert/strict";
import test from "node:test";
import { ROVE_KEYS, roveTo } from "./rove.ts";

const T = true;
const F = false;

test("a line: the arrows step over what cannot take focus and go round, Home and End go to the ends", () => {
  assert.equal(roveTo("ArrowRight", 0, [T, T, T]), 1);
  assert.equal(roveTo("ArrowDown", 0, [T, F, T]), 2);
  assert.equal(roveTo("ArrowRight", 2, [T, T, T]), 0);
  assert.equal(roveTo("ArrowLeft", 0, [T, T, F]), 1);
  assert.equal(roveTo("ArrowUp", 1, [T, T, T]), 0);
  assert.equal(roveTo("Home", 2, [F, T, T]), 1);
  assert.equal(roveTo("End", 0, [T, T, F]), 1);
});

test("a line: nowhere to go is -1 (already there, alone, another key, not in the group)", () => {
  assert.equal(roveTo("End", 1, [T, T, F]), -1);
  assert.equal(roveTo("ArrowRight", 0, [T]), -1);
  assert.equal(roveTo("ArrowRight", 0, [T, F, F]), -1);
  assert.equal(roveTo("Enter", 0, [T, T]), -1);
  assert.equal(roveTo("ArrowRight", -1, [T, T]), -1);
  assert.ok(!ROVE_KEYS.has("Enter") && ROVE_KEYS.has("Home"));
});

test("a grid of seven: a row at a time up and down, the edges stop, Home and End stay in the row", () => {
  // Two blanks, then twelve days in two rows; the day at index 9 cannot be picked.
  const g = [F, F, T, T, T, T, T, T, T, F, T, T, T, T];
  assert.equal(roveTo("ArrowLeft", 2, g, 7), -1);
  assert.equal(roveTo("ArrowRight", 6, g, 7), 7);
  assert.equal(roveTo("ArrowLeft", 7, g, 7), 6);
  assert.equal(roveTo("ArrowRight", 8, g, 7), 10);
  assert.equal(roveTo("ArrowDown", 3, g, 7), 10);
  assert.equal(roveTo("ArrowDown", 2, g, 7), -1);
  assert.equal(roveTo("ArrowUp", 10, g, 7), 3);
  assert.equal(roveTo("ArrowUp", 7, g, 7), -1);
  assert.equal(roveTo("ArrowDown", 10, g, 7), -1);
  assert.equal(roveTo("Home", 5, g, 7), 2);
  assert.equal(roveTo("Home", 2, g, 7), -1);
  assert.equal(roveTo("End", 2, g, 7), 6);
  assert.equal(roveTo("End", 7, g, 7), 13);
  assert.equal(roveTo("Home", 13, g, 7), 7);
  assert.equal(roveTo("ArrowRight", 13, g, 7), -1);
});
