import assert from "node:assert/strict";
import { test } from "node:test";
import { fullOf, isSparse, sparseOf } from "./saved.ts";

type S = {
  v: number;
  rate: string;
  fee: 3 | 5;
  discounts: Record<string, string>;
  items: { id: string; name: string; cash: string; price: string }[];
};
const base: S = {
  v: 2,
  rate: "2700",
  fee: 3,
  discounts: { card: "0", gift: "8" },
  items: [
    { id: "a", name: "A", cash: "100", price: "1" },
    { id: "b", name: "B", cash: "200", price: "2" },
  ],
};

test("nothing changed: only the version is stored, and it reads back as the defaults", () => {
  const saved = sparseOf(base, base);
  assert.deepEqual(saved, { v: 3 });
  assert.deepEqual(fullOf(saved, base), base);
});

test("a field left alone follows a new default; a changed one stays", () => {
  const saved = sparseOf({ ...base, fee: 5 as const }, base);
  assert.deepEqual(saved, { v: 3, fee: 5 });
  const later = { ...base, rate: "3000" };
  const s = fullOf(saved, later);
  assert.equal(s.rate, "3000");
  assert.equal(s.fee, 5);
});

test("rows: an edited field stays, its other fields and new default rows follow the admin", () => {
  const edited = { ...base, items: [{ ...base.items[0], price: "1.5" }, base.items[1]] };
  const saved = sparseOf(edited, base);
  assert.deepEqual(saved, { v: 3, items: { edit: { a: { price: "1.5" } } } });
  const later = {
    ...base,
    items: [{ id: "a", name: "A2", cash: "120", price: "1" }, base.items[1], { id: "c", name: "C", cash: "300", price: "3" }],
  };
  assert.deepEqual(fullOf(saved, later).items, [
    { id: "a", name: "A2", cash: "120", price: "1.5" },
    base.items[1],
    { id: "c", name: "C", cash: "300", price: "3" },
  ]);
});

test("rows: one taken out stays out, one added comes after the defaults, a re-added default goes back to its place", () => {
  const mine = { id: "c-1", name: "mine", cash: "50", price: "0.5" };
  const saved = sparseOf({ ...base, items: [base.items[1], mine] }, base);
  assert.deepEqual(saved, { v: 3, items: { removed: ["a"], added: [mine] } });
  assert.deepEqual(fullOf(saved, base).items, [base.items[1], mine]);
  const back = sparseOf({ ...base, items: [base.items[1], mine, base.items[0]] }, base);
  assert.deepEqual(fullOf(back, base).items, [...base.items, mine]);
});

test("rows: an edit on a row the admin took away is dropped", () => {
  const saved = sparseOf({ ...base, items: [{ ...base.items[0], price: "9" }, base.items[1]] }, base);
  assert.deepEqual(fullOf(saved, { ...base, items: [base.items[1]] }).items, [base.items[1]]);
});

test("maps keep only their changed keys", () => {
  const saved = sparseOf({ ...base, discounts: { card: "0", gift: "10" } }, base);
  assert.deepEqual(saved, { v: 3, discounts: { gift: "10" } });
  assert.deepEqual(fullOf(saved, { ...base, discounts: { card: "1", gift: "8", new: "5" } }).discounts, {
    card: "1",
    gift: "10",
    new: "5",
  });
});

test("only a v3 object is read as sparse", () => {
  assert.equal(isSparse({ v: 3 }), true);
  assert.equal(isSparse({ v: 2, rate: "1" }), false);
  assert.equal(isSparse(null), false);
  assert.equal(isSparse([]), false);
});
