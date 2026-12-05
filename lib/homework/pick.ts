// The characters a member picked for the homework page. They are kept with the member's account
// (lib/homework/server.ts); until 2026-12 they were kept in a cookie of the browser, ids joined with ".", and a
// browser that still has one gets it moved on its next visit (settlePick there). Pure: parsing only.

/** The cookie of before. Nothing sets it any more; it can go from the code once the last one has run out (400 days). */
export const PICK_COOKIE = "maple_hw_pick";
/** NEXON's character ids are 32 or 64 hex characters. */
const OCID = /^[0-9a-f]{32,64}$/;
export const isOcid = (v: unknown): v is string => typeof v === "string" && OCID.test(v);

/** The picked ids out of what is kept (or the old cookie's value, or what a form sent): well-formed ones, each once, at most `max`. */
export function cleanPick(value: unknown, max: number): string[] {
  const parts = typeof value === "string" ? value.split(".") : Array.isArray(value) ? value : [];
  const out: string[] = [];
  for (const p of parts) {
    if (!isOcid(p) || out.includes(p)) continue;
    out.push(p);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * What the picker opens with. The member's own pick, as the server reads it at that moment, always stands: what the
 * page showed before may be older (a list that failed then and came back now) and must not replace it. Only
 * without a pick of the member's own does the picker start from the characters on show.
 */
export function startingPick(found: { picking: boolean; picked: string[] }, shown: string[]): string[] {
  return found.picking ? found.picked : shown;
}
