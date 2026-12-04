// Number fields keep the plain text ("1234567.5") and show it with commas ("1,234,567.5"):
// every field writes 1,000 · 1,000,000 the same way (user, 2026-11-17).

const keepRe = (decimal: boolean) => (decimal ? /[0-9.]/ : /[0-9]/);

/**
 * What was typed → digits (and one "." when decimals are allowed), at most `most` characters (12 unless the field
 * says otherwise). Commas drop out.
 */
export function cleanNumberText(text: string, decimal = false, most = 12): string {
  const kept = text.replace(decimal ? /[^0-9.]/g : /[^0-9]/g, "");
  const dot = kept.indexOf(".");
  const one = dot < 0 ? kept : kept.slice(0, dot + 1) + kept.slice(dot + 1).replace(/\./g, "");
  return one.slice(0, most);
}

/** "1234567.5" → "1,234,567.5": commas in the whole part only, the rest as typed ("1." stays "1."). */
export function groupDigits(text: string): string {
  const dot = text.indexOf(".");
  const whole = dot < 0 ? text : text.slice(0, dot);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return dot < 0 ? grouped : grouped + text.slice(dot);
}

/** How many kept characters (digits, ".") sit before `caret` in the field's text. */
export function keptBefore(text: string, caret: number, decimal = false): number {
  const re = keepRe(decimal);
  let n = 0;
  for (let i = 0; i < Math.min(caret, text.length); i++) if (re.test(text[i])) n++;
  return n;
}

/** Caret position right after the `kept`-th kept character of `text`, so commas added or removed do not move it. */
export function caretAfter(text: string, kept: number, decimal = false): number {
  if (kept <= 0) return 0;
  const re = keepRe(decimal);
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    if (re.test(text[i])) n++;
    if (n === kept) return i + 1;
  }
  return text.length;
}

/**
 * Delete pressed right before a comma removes only the comma, which grouping puts straight back: the caret would stay
 * before it for good (review 2026-11-18). Then the digit after the comma goes too, as Backspace on a comma goes past
 * it. `text` / `caret` = the field after the browser's delete, `before` = the plain text before it.
 */
export function forwardDeleteText(text: string, caret: number, before: string, decimal = false): string {
  if (cleanNumberText(text, decimal) !== cleanNumberText(before, decimal)) return text;
  const next = text.slice(caret).search(keepRe(decimal));
  return next < 0 ? text : text.slice(0, caret + next) + text.slice(caret + next + 1);
}

/** What a number field holds ("1,234.5") as a number; text that is not one = `fallback`. */
export const parseNum = (text: string, fallback = 0) => {
  // Saved settings from older versions may hold a number instead of text.
  const n = parseFloat(typeof text === "string" ? text.replace(/,/g, "") : String(text));
  return Number.isFinite(n) ? n : fallback;
};
