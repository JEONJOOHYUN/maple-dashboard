// Reads the meso and the 솔 에르다 조각 count off a capture of the inventory, in the browser, by comparing pixels with
// the shapes the game draws (capture-shapes.ts): no model, nothing downloaded, the picture never leaves the page.
//
// The game draws these without smoothing, so a capture taken as it is matches to the pixel. One that was enlarged or
// saved with loss (JPG) matches nothing: what cannot be read comes back null, never as a guess.
import { COIN, COUNT_GLYPHS, MESO_GLYPHS, POINTS_EDGE, SHARD, SHARD_NEW, SHARD_NEW_REST, SHARD_REST } from "./capture-shapes.ts";

/** RGBA bytes, row by row: what a canvas gives. */
export type Pixels = { w: number; h: number; data: ArrayLike<number> };
export type Box = { x: number; y: number; w: number; h: number };
export type CaptureRead = {
  meso: number | null;
  /** The pieces of every slot that holds them, added up. Null when no slot was found or one could not be read. */
  shards: number | null;
  /**
   * False when a count ends before the part of the slot whose pixels are known: a digit hidden right after it could
   * not be told from the icon behind, so the count is shown to be looked at, not as read.
   */
  shardsSure: boolean;
  /** Where each was looked for, to show on the picture: the meso line, and the slots of the pieces. */
  mesoBox: Box | null;
  shardBoxes: Box[];
};

const at = (img: Pixels, x: number, y: number): number => {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return -1;
  const i = (y * img.w + x) * 4;
  return (img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2];
};

/** Every place where all the points of an icon ([dx, dy, rgb, …]) match exactly. */
export function findIcon(img: Pixels, points: readonly number[]): [number, number][] {
  let maxX = 0;
  let maxY = 0;
  for (let i = 0; i < points.length; i += 3) {
    maxX = Math.max(maxX, points[i]);
    maxY = Math.max(maxY, points[i + 1]);
  }
  // Nearly every place fails on the first point: that one is compared on the bytes themselves, the rest only where
  // it matched (a 4K screenshot is eight million places).
  const { data, w } = img;
  const r = points[2] >> 16;
  const g = (points[2] >> 8) & 255;
  const b = points[2] & 255;
  const hits: [number, number][] = [];
  for (let y = 0; y + maxY < img.h; y++) {
    let i = ((y + points[1]) * w + points[0]) * 4;
    next: for (let x = 0; x + maxX < w; x++, i += 4) {
      if (data[i] !== r || data[i + 1] !== g || data[i + 2] !== b) continue;
      for (let p = 3; p < points.length; p += 3) if (at(img, x + points[p], y + points[p + 1]) !== points[p + 2]) continue next;
      hits.push([x, y]);
    }
  }
  return hits;
}

type Run = { x: number; w: number; shape: string };
/** The runs of columns that have ink, each with its shape (rows joined by "|", "#" = ink). */
function runsOf(ink: (x: number, y: number) => boolean, x0: number, x1: number, rows: readonly number[]): Run[] {
  const runs: Run[] = [];
  let start = -1;
  for (let x = x0; x <= x1 + 1; x++) {
    const any = x <= x1 && rows.some((y) => ink(x, y));
    if (any && start < 0) start = x;
    if (!any && start >= 0) {
      const from = start;
      const w = x - from;
      runs.push({ x: from, w, shape: rows.map((y) => Array.from({ length: w }, (_, i) => (ink(from + i, y) ? "#" : ".")).join("")).join("|") });
      start = -1;
    }
  }
  return runs;
}

// The meso: one colour on white, right of the coin, ten rows tall. Two windows draw it. The inventory: the white
// starts right after the coin. The storage: the coin sits in a grey button, so the white starts after that, the
// line is a row lower, and the pill's round edge is a column wider. In both the white ends in that edge: nine
// columns after a digit of full width (ten after a 1, which is narrower), the edge's own shades, then the panel's
// grey. Offsets are from the coin's box.
export const MESO_LINE = { ink: 0x606871, paper: 0xffffff, tops: [5, 6], rows: 10, left: 18, skip: 12, tail: 9, slack: 3, edge: 3, beyond: 0xd1d4d6, lead: 16, widest: 240, toPoints: 5, toFrame: 6, frame: 0xeeeeee, stack: 24 };

/** The line beside the coin, read at each height it is drawn at: the first that gives a number. */
/** `stop` = the first column past the white, `end` = the panel's first column after the pill's round edge. */
type Line = { meso: number | null; box: Box; rows: number[]; stop: number; end: number };
function mesoLine(img: Pixels, coin: [number, number]): Line {
  const tries = MESO_LINE.tops.map((top) => lineAt(img, coin, top));
  return tries.find((t) => t.meso !== null) ?? tries[0];
}

const rowsFrom = (top: number) => Array.from({ length: MESO_LINE.rows }, (_, i) => top + i);
const writtenOn = (img: Pixels, rows: number[]) => (x: number) => rows.every((y) => at(img, x, y) === MESO_LINE.ink || at(img, x, y) === MESO_LINE.paper);
const panelOn = (img: Pixels, rows: number[]) => (x: number) => rows.every((y) => at(img, x, y) === MESO_LINE.beyond);

function lineAt(img: Pixels, [ox, oy]: [number, number], top: number): Line {
  const rows = rowsFrom(oy + top);
  const written = writtenOn(img, rows);
  // Past what stands between the coin and the white (the storage's button).
  let x0 = ox + MESO_LINE.left;
  while (x0 < ox + MESO_LINE.left + MESO_LINE.skip && !written(x0)) x0++;
  return lineFrom(img, rows, x0, false);
}

/**
 * The line on `rows`, its white starting at `x0`. `lead`: the start is not known to be the line's own (no coin before
 * it), so the number counts only after more white than any gap inside a number (a picture cut through the number
 * leaves a glyph or a gap of a few columns before what is left).
 */
function lineFrom(img: Pixels, rows: number[], x0: number, lead: boolean): Line {
  const written = writtenOn(img, rows);
  const panel = panelOn(img, rows);
  // The line ends where the white it is written on does.
  let x1 = x0;
  while (x1 < img.w && written(x1)) x1++;
  const runs = runsOf((x, y) => at(img, x, y) === MESO_LINE.ink, x0, x1 - 1, rows);
  const from = runs[0]?.x ?? x0;
  const last = runs.at(-1);
  const to = last ? last.x + last.w : x1;
  const box = { x: from - 3, y: rows[0] - 3, w: to - from + 6, h: MESO_LINE.rows + 6 };
  // The number is whole only when the line runs to the pill's own end: one that stops at the picture's edge, or
  // at something lying over it, would be read as its first digits. The end is known by its shape, not by one
  // distance (the last glyph's own width moves it): room after the last glyph, a column or more of the round edge
  // (not flat grey at once: that is something grey lying over the line), then the panel.
  const room = x1 - to;
  let edge = 1;
  while (edge <= MESO_LINE.edge && !panel(x1 + edge)) edge++;
  const whole = !!last && (!lead || from - x0 >= MESO_LINE.lead) && room >= MESO_LINE.tail - 1 && room <= MESO_LINE.tail + MESO_LINE.slack && !panel(x1) && edge <= MESO_LINE.edge;
  const text = runs.map((r) => MESO_GLYPHS[r.shape] ?? "?").join("");
  return { meso: whole && !text.includes("?") ? mesoOfLine(text) : null, box, rows, stop: x1, end: x1 + edge };
}

/**
 * With no coin in the picture (cut off at its left): the line found by its own ink, the number read only when what is
 * before it is white enough to be the start of the line (the number sits at the right of the white). More than one
 * such line is more than one window: none is read.
 */
function lineWithoutCoin(img: Pixels): Line | null {
  const found: Line[] = [];
  const { data, w } = img;
  const [r, g, b] = [MESO_LINE.ink >> 16, (MESO_LINE.ink >> 8) & 255, MESO_LINE.ink & 255];
  for (let y = 1; y + MESO_LINE.rows <= img.h; y++) {
    for (let x = 0; x < w; x++) {
      // A glyph's top: ink with the white above it. The ink is compared on the bytes (nearly every pixel fails there).
      const i = (y * w + x) * 4;
      if (data[i] !== r || data[i + 1] !== g || data[i + 2] !== b || at(img, x, y - 1) !== MESO_LINE.paper) continue;
      const rows = rowsFrom(y);
      const written = writtenOn(img, rows);
      if (!written(x)) continue;
      // The whole white once, then on past it. Wider than a pill (184 columns in the narrow inventory) is not one.
      let x0 = x;
      while (x0 > 0 && x - x0 <= MESO_LINE.widest && written(x0 - 1)) x0--;
      while (x + 1 < img.w && x - x0 <= MESO_LINE.widest && written(x + 1)) x++;
      if (x - x0 >= MESO_LINE.widest) {
        while (x + 1 < img.w && written(x + 1)) x++;
        continue;
      }
      const line = lineFrom(img, rows, x0, true);
      if (line.meso !== null && mesoPill(img, line)) found.push(line);
    }
  }
  return found.length === 1 ? found[0] : null;
}

/**
 * The maple points are drawn like the meso, and with the coin gone nothing on the left tells them apart: a line is
 * taken as the meso only on what shows it is. The wide inventory: `toPoints` columns of panel after its pill, then the
 * round left edge of the points' pill. The narrow one: `toFrame` columns of panel, then the window's frame (after
 * the points' pill too), and the points' pill `stack` rows under it, ending where it does. Anything else (the
 * points' line with the meso covered or cut off, the picture ending) is not read.
 */
function mesoPill(img: Pixels, line: Line): boolean {
  const panel = panelOn(img, line.rows);
  let grey = 0;
  while (line.end + grey < img.w && panel(line.end + grey)) grey++;
  const next = line.end + grey;
  if (grey === MESO_LINE.toPoints && line.rows.every((y, i) => at(img, next, y) === POINTS_EDGE[i])) return true;
  if (grey !== MESO_LINE.toFrame || !line.rows.every((y) => at(img, next, y) === MESO_LINE.frame)) return false;
  // The points' pill ends as this one does: its white tail up to the same column, then its edge, then the panel.
  const under = line.rows.map((y) => y + MESO_LINE.stack);
  if (under[under.length - 1] >= img.h) return false;
  const written = writtenOn(img, under);
  for (let x = line.stop - (MESO_LINE.tail - 1); x < line.stop; x++) if (!written(x)) return false;
  return !written(line.stop) && under.every((y) => at(img, line.end, y) === MESO_LINE.beyond);
}

/** "424억4559만1283" → 42,445,591,283. Digits alone are the number itself. */
export function mesoOfLine(text: string): number | null {
  const m = /^(?:(\d{1,5})억)?(?:(\d{1,4})만)?(\d{1,4})?$/.exec(text);
  if (m && text) return Number(m[1] ?? 0) * 100_000_000 + Number(m[2] ?? 0) * 10_000 + Number(m[3] ?? 0);
  return /^\d{1,13}$/.test(text) ? Number(text) : null;
}

// A slot's count: nine rows going from white to sky blue, inside a black line. Offsets are from the icon's box.
export const COUNT_LINE = { fill: [0xffffff, 0xffffff, 0xffffff, 0xffffff, 0xeeffff, 0xddeeff, 0xbbddff, 0xaaccff, 0x99ccff], top: 29, left: 4, width: 40, gap: 2 };
const SLOT = { w: 46, h: 42 };

/**
 * The two looks of the slot: as it is, and as the game marks it while its pieces are newly got (the usual look right
 * after hunting). `rest` is the slot beside the count, on the count's rows, from the first column that is known.
 */
const SLOT_LOOKS = [
  { icon: SHARD, rest: SHARD_REST },
  { icon: SHARD_NEW, rest: SHARD_NEW_REST },
];

function slotCount(img: Pixels, [ox, oy]: [number, number], rest: readonly number[]): { count: number; sure: boolean } | null {
  const rows = COUNT_LINE.fill.map((_, i) => oy + COUNT_LINE.top + i);
  const coloured = (x: number, y: number) => at(img, x, y) === COUNT_LINE.fill[y - rows[0]];
  // A digit's pixel has its row's colour and nothing beside it but the digit and its black line: a white speck of
  // the icon behind is not one.
  const part = (x: number, y: number) => coloured(x, y) || at(img, x, y) === 0;
  const ink = (x: number, y: number) => coloured(x, y) && part(x - 1, y) && part(x + 1, y) && part(x, y - 1) && part(x, y + 1);
  // The digits start at the slot's left and follow each other two columns apart (their black lines). Anything that
  // breaks the row means a digit is covered: the count is not read from the digits that are left.
  let text = "";
  let next = ox + COUNT_LINE.left;
  for (const r of runsOf(ink, next, next + COUNT_LINE.width, rows)) {
    if (r.x !== next) return null;
    text += COUNT_GLYPHS[r.shape] ?? "?";
    next = r.x + r.w + COUNT_LINE.gap;
  }
  if (!/^\d{1,5}$/.test(text)) return null;
  // After the last digit: no black line of a digit that follows, and from there on the slot as it is known.
  const after = next - 1;
  for (let y = rows[0] - 1; y <= rows[rows.length - 1] + 1; y++) if (at(img, after, y) === 0) return null;
  for (let i = 0; i < rest.length; i += 3) if (ox + rest[i] >= after && at(img, ox + rest[i], oy + rest[i + 1]) !== rest[i + 2]) return null;
  // `rest` is laid out row by row: its first point has the first column it knows.
  return { count: Number(text), sure: after >= ox + rest[0] };
}

export function readCapture(img: Pixels): CaptureRead {
  const out: CaptureRead = { meso: null, shards: null, shardsSure: false, mesoBox: null, shardBoxes: [] };
  // More than one coin is more than one inventory in the picture: there is no telling which is meant.
  const coins = findIcon(img, COIN);
  const line = coins.length === 1 ? mesoLine(img, coins[0]) : coins.length === 0 ? lineWithoutCoin(img) : null;
  if (line) {
    out.meso = line.meso;
    out.mesoBox = line.box;
  }
  const slots = SLOT_LOOKS.flatMap((look) => findIcon(img, look.icon).map((place) => ({ place, rest: look.rest })));
  out.shardBoxes = slots.map(({ place: [x, y] }) => ({ x, y, w: SLOT.w, h: SLOT.h }));
  const counts = slots.map((s) => slotCount(img, s.place, s.rest));
  if (counts.length > 0 && counts.every((c) => c !== null)) {
    out.shards = counts.reduce((a, c) => a + (c?.count ?? 0), 0);
    out.shardsSure = counts.every((c) => c?.sure);
  }
  return out;
}
