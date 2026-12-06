// Shared pieces for the result pictures drawn on a canvas (boss split, starforce quote): theme colours read from
// the page, a few drawing helpers, and the "copy as picture" step with its file fallback.

/** A theme token as the page has it now (light or dark), or `fallback` when it is not set. */
export function cssVar(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** The body text of every picture: the page's Korean font, then the system one. */
const BODY_FONT = `"Pretendard Variable", "Malgun Gothic", sans-serif`;

/** The pictures' two font stacks: `body` for words, `num` for amounts (the maple number font first when the page has it). */
export function imageFonts() {
  const maple = cssVar("--font-maple", "");
  return { body: BODY_FONT, num: maple ? `${maple}, ${BODY_FONT}` : BODY_FONT };
}

/**
 * Waits for the glyphs a picture draws: canvas text does not wait for a web font, it falls back. Pretendard is split
 * by unicode-range, so `text` (every word on the picture) says which pieces to fetch; the number font is asked for
 * its digits at the picture's largest amount size, `numPx`. A font that fails to load leaves the fallback.
 */
export async function loadImageFonts(text: string, numPx: number, numGlyphs: string) {
  const { body, num } = imageFonts();
  await Promise.all([
    document.fonts.load(`700 16px ${body}`, text),
    document.fonts.load(`400 13px ${body}`, text),
    document.fonts.load(`700 ${numPx}px ${num}`, numGlyphs),
  ]).catch(() => undefined);
}

/** The theme colours every picture uses, as the page has them now; the fallbacks are the dark theme's. */
export function basePalette() {
  return {
    bg: cssVar("--card", "oklch(0.226 0.006 91.6)"),
    /** The page's own background: a card inside the picture, a striped row. */
    sheet: cssVar("--background", "oklch(0.181 0.004 106.8)"),
    text: cssVar("--foreground", "oklch(0.956 0.011 84.6)"),
    muted: cssVar("--muted-foreground", "oklch(0.721 0.019 81.3)"),
    line: cssVar("--border", "oklch(0.314 0.011 84.6)"),
    primary: cssVar("--primary", "oklch(0.716 0.188 44.7)"),
    primaryText: cssVar("--primary-text", "oklch(0.751 0.161 46.8)"),
  };
}

const SCALE = 2;
// A canvas past these fails to export on some browsers (older iOS Safari: 4096 × 4096 in area).
const MAX_SIDE = 16_000;

/**
 * A canvas for a picture `width` × `height` (CSS px) drawn at twice the size, with the context scaled so the drawing
 * code works in CSS px. `maxArea` (device px) lowers the scale for a picture with no size limit of its own (a long
 * quote) rather than one that cannot be exported.
 */
export function makeCanvas(width: number, height: number, maxArea = Infinity) {
  const scale = Math.min(SCALE, Math.sqrt(maxArea / (width * height)), MAX_SIDE / height, MAX_SIDE / width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.scale(scale, scale);
  return { canvas, ctx };
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Packs " · "-separated parts into lines no wider than maxWidth (canvas text never wraps). */
export function wrapParts(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const part of text.split(" · ")) {
    const last = lines[lines.length - 1];
    if (last !== undefined && ctx.measureText(`${last} · ${part}`).width <= maxWidth) {
      lines[lines.length - 1] = `${last} · ${part}`;
    } else {
      lines.push(part);
    }
  }
  return lines;
}

export function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))), "image/png")
  );
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type ImageCopyResult = "copied" | "saved" | "error";

/**
 * Puts the picture on the clipboard; where that is not allowed (no image clipboard, blocked permission) it is saved
 * as a file instead. Call it straight from the click handler with the promise, not the finished blob: Safari only
 * accepts a ClipboardItem made inside the click itself.
 */
export async function copyImage(blobPromise: Promise<Blob>, filename: string): Promise<ImageCopyResult> {
  try {
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) throw new Error("no image clipboard");
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blobPromise })]);
    return "copied";
  } catch {
    try {
      downloadBlob(await blobPromise, filename);
      return "saved";
    } catch {
      return "error";
    }
  }
}
