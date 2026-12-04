// Where a key leads inside a group that is one stop for Tab (tabs, radios, the days of a calendar). Pure, so it is
// tested here; the wiring to elements is components/ui/roving.ts.

/** The keys such a group answers to. */
export const ROVE_KEYS: ReadonlySet<string> = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]);

/**
 * Where `key` leads from item `at`; -1 = nowhere. `enabled` = the items in order, false for one that cannot take
 * focus. A line (no `columns`): the arrows step to the next enabled item and go round at the ends, Home and End go
 * to the first and the last. A grid `columns` wide: left and right step by one, up and down by a row, all four stop
 * at the edge; Home and End go to the ends of the row. Empty cells count as items, so that columns line up.
 */
export function roveTo(key: string, at: number, enabled: readonly boolean[], columns = 0): number {
  const n = enabled.length;
  if (at < 0 || at >= n) return -1;
  /** The first enabled item from `from`, stepping by `step`, no further than `lo` and `hi`. */
  const seek = (from: number, step: number, lo = 0, hi = n - 1) => {
    for (let i = from; i >= lo && i <= hi; i += step) if (enabled[i]) return i;
    return -1;
  };
  const back = key === "ArrowLeft" || (!columns && key === "ArrowUp");
  const on = key === "ArrowRight" || (!columns && key === "ArrowDown");
  const row = columns ? at - (at % columns) : 0;
  const end = columns ? Math.min(row + columns, n) - 1 : n - 1;
  let to = -1;
  if (back) to = seek(at - 1, -1);
  else if (on) to = seek(at + 1, 1);
  else if (key === "ArrowUp") to = seek(at - columns, -columns);
  else if (key === "ArrowDown") to = seek(at + columns, columns);
  else if (key === "Home") to = seek(row, 1, row, end);
  else if (key === "End") to = seek(end, -1, row, end);
  // A line goes round, as a group of native radios does.
  if (to < 0 && !columns) to = back ? seek(n - 1, -1, at) : on ? seek(0, 1, 0, at) : -1;
  return to === at ? -1 : to;
}
