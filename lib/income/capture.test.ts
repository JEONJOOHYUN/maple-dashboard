import assert from "node:assert/strict";
import test from "node:test";
import { COIN, COUNT_GLYPHS, MESO_GLYPHS, POINTS_EDGE, SHARD, SHARD_NEW, SHARD_NEW_REST, SHARD_REST } from "./capture-shapes.ts";
import { COUNT_LINE, MESO_LINE, mesoOfLine, readCapture, type Pixels } from "./capture.ts";

// The pictures here are drawn from the shapes themselves, the way the game lays them out: the coin, its line on
// white, and slots with the icon of the pieces and a count. (Real captures were read with the same code outside
// the repository.)
type Picture = { w: number; h: number; data: Uint8Array };
const GREY = 0xd1d4d6;

function blank(w: number, h: number): Picture {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([GREY >> 16, (GREY >> 8) & 255, GREY & 255, 255], i * 4);
  return { w, h, data };
}
const put = (img: Picture, x: number, y: number, rgb: number) => img.data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255], (y * img.w + x) * 4);
const icon = (img: Picture, points: readonly number[], ox: number, oy: number) => {
  for (let i = 0; i < points.length; i += 3) put(img, ox + points[i], oy + points[i + 1], points[i + 2]);
};
const shapeOf = (table: Readonly<Record<string, string>>, ch: string): string[] => {
  const found = Object.entries(table).find(([, c]) => c === ch);
  if (!found) throw new Error(`no shape for ${ch}`);
  return found[0].split("|");
};

/**
 * The coin at (ox, oy) and what is written beside it, ending as the game ends it: `tail` columns of white after the
 * last glyph, a column of the pill's round edge, a column of its shadow, then the panel.
 */
function mesoAt(img: Picture, ox: number, oy: number, text: string, tail: number = MESO_LINE.tail, storage = false, coin = true): number {
  const glyphs = [...text].map((ch) => shapeOf(MESO_GLYPHS, ch));
  const from = ox + MESO_LINE.left + 20;
  const end = from + glyphs.reduce((w, rows) => w + rows[0].length + 1, -1) + tail;
  // The storage window: a round edge of three columns, the coin in a grey button, the line a row lower.
  const edge = storage ? [[0xfcfcfc, 0xffffff], [0xe9ebec, 0xcacfd1], [0xdadddf, 0xcfd2d4]] : [[0xfbfcfc, 0xdce0e1], [0xd0d3d5, 0xd0d3d5]];
  for (let y = oy; y < oy + 22; y++) {
    for (let x = ox; x < end; x++) put(img, x, y, MESO_LINE.paper);
    edge.forEach(([odd, even], i) => put(img, end + i, y, y % 2 ? odd : even));
    if (storage) for (let x = ox + 16; x < ox + MESO_LINE.left + 6; x++) put(img, x, y, 0x9ba5ad);
  }
  const top = MESO_LINE.tops[storage ? 1 : 0];
  // The maple points' pill starts with its round edge where the meso has the coin.
  if (coin) icon(img, COIN, ox, oy);
  else POINTS_EDGE.forEach((rgb, i) => put(img, ox, oy + top + i, rgb));
  let x = from;
  for (const rows of glyphs) {
    rows.forEach((row, r) => [...row].forEach((c, i) => c === "#" && put(img, x + i, oy + top + r, MESO_LINE.ink)));
    x += rows[0].length + 1;
  }
  return end;
}

/** A slot of pieces at (ox, oy) with its count; `marked` = as the game shows pieces that are newly got. */
function slotAt(img: Picture, ox: number, oy: number, count: string, marked = false) {
  icon(img, marked ? SHARD_NEW : SHARD, ox, oy);
  icon(img, marked ? SHARD_NEW_REST : SHARD_REST, ox, oy);
  const fill = new Set<string>();
  let x = ox + COUNT_LINE.left;
  for (const ch of count) {
    const rows = shapeOf(COUNT_GLYPHS, ch);
    rows.forEach((row, r) =>
      [...row].forEach((c, i) => {
        if (c !== "#") return;
        put(img, x + i, oy + COUNT_LINE.top + r, COUNT_LINE.fill[r]);
        fill.add(`${x + i},${oy + COUNT_LINE.top + r}`);
      })
    );
    x += rows[0].length + COUNT_LINE.gap;
  }
  // The black line around every digit.
  for (const key of fill) {
    const [fx, fy] = key.split(",").map(Number);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!fill.has(`${fx + dx},${fy + dy}`)) put(img, fx + dx, fy + dy, 0);
  }
}

function inventory(meso: string, slots: string[]): Picture {
  const img = blank(400, 200);
  mesoAt(img, 20, 160, meso);
  slots.forEach((count, i) => slotAt(img, 24 + i * 47, 30, count));
  return img;
}

test("the meso line and the count of the pieces are read off a capture", () => {
  const got = readCapture(inventory("424억4559만1283", ["268"]));
  assert.equal(got.meso, 42_445_591_283);
  assert.equal(got.shards, 268);
  assert.equal(got.shardsSure, true);
  assert.equal(got.shardBoxes.length, 1);
  assert.ok(got.mesoBox);
});

test("every digit has a shape, in the line and in a count; two slots of pieces add up", () => {
  const got = readCapture(inventory("360억9906만6096", ["10245", "6789"]));
  assert.equal(got.meso, 36_099_066_096);
  assert.equal(got.shards, 10_245 + 6_789);
  assert.equal(readCapture(inventory("1578억2340만", ["3"])).meso, 157_823_400_000);
});

test("a capture without the pieces still gives the meso; one without the coin still gives the pieces", () => {
  assert.deepEqual({ ...readCapture(inventory("1만7795", [])), mesoBox: null }, { meso: 17_795, shards: null, shardsSure: false, mesoBox: null, shardBoxes: [] });
  const img = blank(200, 100);
  slotAt(img, 24, 30, "57");
  const got: Pixels = img;
  assert.equal(readCapture(got).meso, null);
  assert.equal(readCapture(got).shards, 57);
});

test("what does not match to the pixel is not guessed at", () => {
  const img = inventory("424억4559만1283", ["268"]);
  // Saved with loss: every colour a step off.
  const lossy = { ...img, data: img.data.map((v, i) => (i % 4 === 3 ? v : Math.min(255, v + 1))) };
  assert.deepEqual([readCapture(lossy).meso, readCapture(lossy).shards], [null, null]);
  // Enlarged twice.
  const big = blank(img.w * 2, img.h * 2);
  for (let y = 0; y < big.h; y++) for (let x = 0; x < big.w; x++) big.data.set(img.data.subarray(((y >> 1) * img.w + (x >> 1)) * 4, ((y >> 1) * img.w + (x >> 1)) * 4 + 4), (y * big.w + x) * 4);
  assert.deepEqual([readCapture(big).meso, readCapture(big).shards], [null, null]);
  // Two inventories in one picture.
  const two = inventory("5억", []);
  mesoAt(two, 20, 100, "7억");
  assert.equal(readCapture(two).meso, null);
});

test("a number that is partly covered or cut off is not read from what is left of it", () => {
  const cover = (img: Picture, x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(img, x, y, 0x123456);
    return img;
  };
  const cut = (img: Picture, w: number): Picture => {
    const out = blank(w, img.h);
    for (let y = 0; y < img.h; y++) out.data.set(img.data.subarray(y * img.w * 4, (y * img.w + w) * 4), y * w * 4);
    return out;
  };
  // The meso line: its glyphs start 38 columns from the coin's box (at x = 58), seven columns each.
  const whole = () => inventory("424억4559만1283", []);
  assert.equal(readCapture(whole()).meso, 42_445_591_283);
  assert.equal(readCapture(cut(whole(), 58 + 7 * 3)).meso, null, "cut after 424");
  assert.equal(readCapture(cut(whole(), 58 + 7 * 3 + 20)).meso, null, "cut after 424억");
  assert.equal(readCapture(cover(whole(), 58 + 34, 150, 200, 40)).meso, null, "the right of the line covered");
  assert.equal(readCapture(cover(whole(), 40, 150, 30, 40)).meso, null, "the left of the line covered");
  // The count: digits six wide, two apart, from four columns into the slot (at x = 28); rows 59 … 67.
  const slot = (count: string) => inventory("5억", [count]);
  assert.equal(readCapture(slot("268")).shards, 268);
  assert.equal(readCapture(cover(slot("268"), 28, 58, 7, 11)).shards, null, "the first digit covered");
  assert.equal(readCapture(cover(slot("268"), 36, 58, 7, 11)).shards, null, "the middle digit covered");
  assert.equal(readCapture(cover(slot("268"), 43, 58, 12, 11)).shards, null, "the last digit covered");
  assert.equal(readCapture(cover(slot("268"), 46, 58, 12, 11)).shards, null, "half of the last digit covered");
  assert.equal(readCapture(cover(slot("12"), 55, 50, 12, 30)).shards, null, "the slot covered beside a short count");
  assert.equal(readCapture(cut(slot("268"), 46)).shards, null, "cut through the count");
});

test("a count that ends before the known part of the slot is given as one to look at", () => {
  const sure = (counts: string[]) => readCapture(inventory("5억", counts)).shardsSure;
  // Two digits reach the known part (since a capture of 43 pieces); one leaves columns where a hidden digit cannot be
  // told from the icon.
  assert.deepEqual([sure(["268"]), sure(["10245"]), sure(["57"]), sure(["3"])], [true, true, true, false]);
  assert.equal(sure(["268", "3"]), false, "one short count among the slots");
  assert.equal(sure([]), false);
  // The last digit hidden together with its black line: the slot beside what is left is not the slot, so nothing is read.
  const hidden = inventory("5억", ["268"]);
  for (let y = 58; y <= 68; y++) for (let x = 43; x <= 50; x++) put(hidden, x, y, 0x123456);
  const got = readCapture(hidden);
  assert.deepEqual([got.shards, got.shardsSure], [null, false]);
});

test("the slot marked as newly got is read too, and is sure from two digits on", () => {
  const marked = (count: string, plain: string[] = []) => {
    const img = inventory("5억", plain);
    slotAt(img, 24 + plain.length * 47, 30, count, true);
    return readCapture(img);
  };
  assert.deepEqual([marked("69").shards, marked("69").shardsSure], [69, true]);
  assert.deepEqual([marked("1024").shards, marked("1024").shardsSure], [1024, true]);
  assert.deepEqual([marked("7").shards, marked("7").shardsSure], [7, false]);
  // A plain slot and a marked one in one inventory add up.
  const both = marked("69", ["268"]);
  assert.deepEqual([both.shards, both.shardsSure, both.shardBoxes.length], [337, true, 2]);
  // The second digit hidden with its black line: where the marked slot is known, what lies over it shows.
  const img = inventory("5억", []);
  slotAt(img, 24, 30, "69", true);
  for (let y = 58; y <= 68; y++) for (let x = 35; x <= 43; x++) put(img, x, y, 0x123456);
  assert.equal(readCapture(img).shards, null);
});

test("the end of the line is known by its shape: a last digit that is narrow moves it, a flat cover is not it", () => {
  const read = (text: string, tail: number) => {
    const img = blank(400, 200);
    mesoAt(img, 20, 160, text, tail);
    return readCapture(img).meso;
  };
  // A 1 at the end stands a column further from the edge than the other digits (the real capture that showed it).
  assert.equal(read("609억1787만4971", MESO_LINE.tail + 1), 60_917_874_971);
  assert.equal(read("5억", MESO_LINE.tail - 1), 500_000_000);
  assert.equal(read("5억", MESO_LINE.tail + MESO_LINE.slack), 500_000_000);
  assert.equal(read("5억", MESO_LINE.tail - 2), null, "too close to the edge");
  assert.equal(read("5억", MESO_LINE.tail + MESO_LINE.slack + 1), null, "too far from the edge");
  // Something of the panel's own grey lying over the last digits: it ends the white, but it is not the pill's edge.
  const img = inventory("424억4559만1283", []);
  for (let y = 150; y < 190; y++) for (let x = 58 + 7 * 3 + MESO_LINE.tail; x < 400; x++) put(img, x, y, GREY);
  assert.equal(readCapture(img).meso, null);
});

test("the storage window's line is read too: after its button, a row lower, a wider edge", () => {
  const read = (text: string, cutAt?: number) => {
    const img = blank(400, 200);
    mesoAt(img, 20, 160, text, MESO_LINE.tail, true);
    if (cutAt === undefined) return readCapture(img).meso;
    const cut = blank(cutAt, img.h);
    for (let y = 0; y < img.h; y++) cut.data.set(img.data.subarray(y * img.w * 4, (y * img.w + cutAt) * 4), y * cutAt * 4);
    return readCapture(cut).meso;
  };
  assert.equal(read("5만"), 50_000);
  assert.equal(read("50억5만"), 5_000_050_000);
  assert.equal(read("609억1787만4971"), 60_917_874_971);
  assert.equal(read("50억5만", 58 + 7 * 2 + 12), null, "cut after 50억");
});

test("with the coin cut off the meso is read only where it shows to be the meso, never the maple points", () => {
  const cut = (img: Picture, left: number, top = 0, right = img.w, bottom = img.h): Picture => {
    const out = blank(right - left, bottom - top);
    for (let y = 0; y < out.h; y++) out.data.set(img.data.subarray(((y + top) * img.w + left) * 4, ((y + top) * img.w + right) * 4), y * out.w * 4);
    return out;
  };
  const cover = (img: Picture, x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(img, x, y, 0x123456);
    return img;
  };
  // The wide inventory: the round edge of the points' pill five columns of panel after the meso's (two edge columns).
  const wideAt = () => {
    const img = blank(400, 200);
    const end = mesoAt(img, 20, 160, "5억5029만4905");
    mesoAt(img, end + 2 + MESO_LINE.toPoints, 160, "1만7795", MESO_LINE.tail, false, false);
    return { img, end };
  };
  const { img: wide, end } = wideAt();
  assert.equal(readCapture(wide).meso, 550_294_905);
  // The coin is at 20 … 35, the glyphs from 58.
  assert.equal(readCapture(cut(wide, 38)).meso, 550_294_905, "the coin cut off");
  assert.equal(readCapture(cut(wide, 58 - MESO_LINE.lead)).meso, 550_294_905, "just enough white before the number");
  assert.equal(readCapture(cut(wide, 58 - MESO_LINE.lead + 1)).meso, null, "too little white: the start may be cut");
  assert.equal(readCapture(cut(wide, 58 + 7)).meso, null, "cut through the number");
  assert.equal(readCapture(cut(wide, end + 3)).meso, null, "only the points left");
  assert.equal(readCapture(cut(wide, 38, 0, end + 2 + MESO_LINE.toPoints)).meso, null, "the points' edge not in the picture");
  assert.equal(readCapture(cut(cover(wideAt().img, 50, 160, 120, 22), 38)).meso, null, "the meso covered");
  // The narrow inventory: the window's frame after the pills, the points under the meso, ending where it does (the
  // game draws the numbers at the right: here the same width).
  const narrowAt = () => {
    const img = blank(300, 220);
    const end = mesoAt(img, 20, 150, "5억5029만4905");
    mesoAt(img, 20, 150 + MESO_LINE.stack, "7억5029만4905", MESO_LINE.tail, false, false);
    for (let y = 0; y < img.h; y++) put(img, end + 2 + MESO_LINE.toFrame, y, MESO_LINE.frame);
    return img;
  };
  assert.equal(readCapture(cut(narrowAt(), 38)).meso, 550_294_905, "the coin cut off, the points under it");
  assert.equal(readCapture(cut(narrowAt(), 38, 140)).meso, 550_294_905, "the line near the top, the points under it");
  assert.equal(readCapture(cut(narrowAt(), 38, 150 + MESO_LINE.stack - 2)).meso, null, "only the points left");
  assert.equal(readCapture(cut(narrowAt(), 38, 0, 300, 150 + MESO_LINE.stack + 8)).meso, null, "the points under it cut off");
  assert.equal(readCapture(cut(cover(narrowAt(), 50, 150, 120, 22), 38)).meso, null, "the meso covered, the points left");
});

test("the line's text as a number", () => {
  assert.equal(mesoOfLine("424억4559만1283"), 42_445_591_283);
  assert.equal(mesoOfLine("5억"), 500_000_000);
  assert.equal(mesoOfLine("5억12"), 500_000_012);
  assert.equal(mesoOfLine("1만7795"), 17_795);
  assert.equal(mesoOfLine("0"), 0);
  assert.equal(mesoOfLine("1283"), 1283);
  assert.equal(mesoOfLine("36099066096"), 36_099_066_096);
  for (const bad of ["", "억", "12만억", "1억2억", "12345만", "?"]) assert.equal(mesoOfLine(bad), null, bad);
});
