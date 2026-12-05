// What a browser keeps of a page's settings: only what the person changed from the defaults the page starts with.
// The defaults come from the admin page, so a field nobody touched follows them when they change; a full copy
// would freeze them at the day of the first edit.

type Row = { id: string };
/** A list of rows by id: fields changed on a default row, default rows taken out, rows the person added. */
export type RowsPatch = { edit?: Record<string, Record<string, unknown>>; removed?: string[]; added?: Row[] };
/** Changed fields only. A list of rows is a RowsPatch, a small object (a map of fields) keeps its changed keys. */
export type Sparse = { v: typeof SPARSE_V; [key: string]: unknown };
export const SPARSE_V = 3;

const isRows = (v: unknown): v is Row[] =>
  Array.isArray(v) && v.every((r) => typeof r === "object" && r !== null && typeof (r as Row).id === "string");
const isMap = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function rowsPatch(rows: Row[], base: Row[]): RowsPatch | null {
  const baseById = new Map(base.map((r) => [r.id, r]));
  const ids = new Set(rows.map((r) => r.id));
  const edit: Record<string, Record<string, unknown>> = {};
  const added: Row[] = [];
  for (const r of rows) {
    const b = baseById.get(r.id);
    if (!b) {
      added.push(r);
      continue;
    }
    const d = mapPatch(r as unknown as Record<string, unknown>, b as unknown as Record<string, unknown>);
    if (d) edit[r.id] = d;
  }
  const removed = base.filter((r) => !ids.has(r.id)).map((r) => r.id);
  const out: RowsPatch = {};
  if (Object.keys(edit).length) out.edit = edit;
  if (removed.length) out.removed = removed;
  if (added.length) out.added = added;
  return Object.keys(out).length ? out : null;
}

function mapPatch(value: Record<string, unknown>, base: Record<string, unknown>): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) if (v !== base[k]) out[k] = v;
  return Object.keys(out).length ? out : null;
}

/** The changed part of `full` against `defaults`, to store. */
export function sparseOf<T extends object>(full: T, defaults: T): Sparse {
  const out: Sparse = { v: SPARSE_V };
  const base = defaults as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(full)) {
    if (k === "v") continue;
    const b = base[k];
    if (isRows(v) && isRows(b)) {
      const p = rowsPatch(v, b);
      if (p) out[k] = p;
    } else if (isMap(v) && isMap(b)) {
      const p = mapPatch(v, b);
      if (p) out[k] = p;
    } else if (v !== b) out[k] = v;
  }
  return out;
}

/**
 * The settings to show: the defaults with the stored changes on top. Default rows keep the defaults' order (one the
 * admin adds shows up, one the admin takes away goes, even if it was edited); rows the person added come after them.
 */
export function fullOf<T extends object>(saved: Sparse, defaults: T): T {
  const out: Record<string, unknown> = { ...(defaults as unknown as Record<string, unknown>) };
  for (const [k, b] of Object.entries(defaults)) {
    const p = saved[k];
    if (k === "v" || p === undefined) continue;
    if (isRows(b)) {
      if (!isMap(p)) continue;
      const { edit = {}, removed = [], added = [] } = p as RowsPatch;
      const gone = new Set(removed);
      const kept = b.filter((r) => !gone.has(r.id)).map((r) => (edit[r.id] ? { ...r, ...edit[r.id] } : r));
      const known = new Set(b.map((r) => r.id));
      out[k] = [...kept, ...(isRows(added) ? added.filter((r) => !known.has(r.id)) : [])];
    } else if (isMap(b)) {
      if (isMap(p)) out[k] = { ...b, ...p };
    } else out[k] = p;
  }
  return out as T;
}

export const isSparse = (raw: unknown): raw is Sparse => isMap(raw) && raw.v === SPARSE_V;
