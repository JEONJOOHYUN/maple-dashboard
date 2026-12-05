// Server side of the shared item dictionary (public.item_dict, migrations 009 · 015 · 020).
// Reads go through one cached copy of the whole table; writes use the service role key after every value was
// checked (lib/enhance/dict.ts). A missing table or a database problem never reaches the page: lookups answer
// with nothing and reports are dropped.
// A row one visitor sent is not served to anyone else until a second address reports the same level or the admin
// checks it (migration 020): before that, one visitor could plant a wrong level and the first one won for everyone.
import "server-only";
import { unstable_cache } from "next/cache";
import { supabase } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { cleanName, confirms, fillOf, type Dict, type ReportItem, type SavedFact } from "./dict";

export const ITEM_DICT_TAG = "item-dict";
const PAGE = 1000;
/** Rows read at most (PostgREST answers 1,000 a call). Far above what the game has; a guard, not a target. */
const MAX_ROWS = 50_000;

const loadAll = unstable_cache(
  async (): Promise<Dict> => {
    const out: Dict = {};
    for (let from = 0; from < MAX_ROWS; from += PAGE) {
      // Read with the visitor key on purpose: its row policy (migration 020) only lets through rows that are not
      // blocked and are confirmed or admin-checked, and that key cannot see first_by or confirmed at all. So this
      // copy, which every visitor is served, never holds a row only one address has vouched for.
      const { data, error } = await supabase
        .from("item_dict")
        .select("name, level, icon, part")
        .order("name")
        .range(from, from + PAGE - 1);
      // A thrown error is not cached: the next lookup asks again.
      if (error) throw error;
      for (const row of data ?? []) {
        // A name no report could carry (a key of every object, a control character) never reaches a browser.
        if (cleanName(row.name) !== row.name) continue;
        out[row.name as string] = { level: row.level as number, icon: row.icon as string, part: row.part as string };
      }
      if (!data || data.length < PAGE) break;
    }
    return out;
  },
  ["item-dict"],
  { revalidate: 3600, tags: [ITEM_DICT_TAG] },
);

/** What the dictionary has for these names. */
export async function lookupDict(names: string[]): Promise<Dict> {
  const all = await loadAll();
  const out: Dict = {};
  for (const name of names) if (Object.hasOwn(all, name)) out[name] = all[name];
  return out;
}

/**
 * Whether this server may write what browsers report. Only the live site does: a local or preview build shares the
 * database, and test runs once filled the dictionary with made-up names (190 rows, removed 2026-11-25).
 * `ITEM_DICT_WRITE=1` turns it on elsewhere, for checking the reports themselves.
 */
export const DICT_WRITES = process.env.VERCEL_ENV === "production" || process.env.ITEM_DICT_WRITE === "1";

/**
 * Save a checked report from the address tagged `by` (lib/rate-limit.ts `tag`, never the address itself). New names
 * are inserted unconfirmed, marked with `by` (a name someone else inserted in the meantime is left alone: the first
 * level stays). A saved, unconfirmed row is confirmed when this report agrees with it from another address
 * (lib/enhance/dict.ts `confirms`); a different level changes nothing. Saved items only get an icon or a part they
 * did not have. A name the admin blocked is a row that is still there: it is neither added again, confirmed nor
 * filled in. Returns how many rows changed (confirmations included: the served copy must be read again), how many
 * of them are new, and `taken` = the reported names the dictionary holds (every one that is not blocked).
 */
export async function saveDict(items: ReportItem[], by: string): Promise<{ changed: number; added: number; taken: string[] }> {
  if (items.length === 0) return { changed: 0, added: 0, taken: [] };
  const db = supabaseAdmin();
  const readSaved = async (names: string[]): Promise<[string, SavedFact][]> => {
    const { data, error } = await db.from("item_dict").select("name, level, icon, part, blocked, confirmed, first_by").in("name", names);
    if (error) throw error;
    return (data ?? []).map((row): [string, SavedFact] => [
      row.name as string,
      { level: row.level as number, icon: row.icon as string, part: row.part as string, blocked: row.blocked === true, confirmed: row.confirmed === true, firstBy: String(row.first_by ?? "") },
    ]);
  };
  const saved = new Map(await readSaved(items.map((it) => it.name)));

  let changed = 0;
  const fresh = items.filter((it) => !saved.has(it.name)).map((it) => ({ ...it, first_by: by, confirmed: false }));
  if (fresh.length > 0) {
    const { data: inserted, error: insertError } = await db.from("item_dict").upsert(fresh, { onConflict: "name", ignoreDuplicates: true }).select("name");
    if (insertError) throw insertError;
    changed += inserted?.length ?? 0;
    // A name another report inserted between the read above and this insert was skipped: read that row, so this
    // report can still confirm (or fill) it below. Without this, two addresses reporting a new item at the same
    // moment both saw "not saved", neither confirmed, and both were told it was taken, so neither sent it again.
    const won = new Set((inserted ?? []).map((row) => row.name as string));
    const lost = fresh.filter((it) => !won.has(it.name)).map((it) => it.name);
    if (lost.length > 0) for (const [name, fact] of await readSaved(lost)) saved.set(name, fact);
  }
  const added = changed;
  for (const it of items) {
    const old = saved.get(it.name);
    if (old && confirms(old, it, by)) {
      // One conditional update carries the whole rule, so it holds against what the row is at that moment: two
      // reports arriving together confirm it once, and an admin's change or block in between is not undone.
      let confirm = db
        .from("item_dict")
        .update({ confirmed: true, updated_at: new Date().toISOString() })
        .eq("name", it.name)
        .eq("blocked", false)
        .eq("confirmed", false)
        .eq("level", it.level)
        .neq("first_by", by);
      if (it.icon) confirm = confirm.in("icon", ["", it.icon]);
      const { data: confirmed, error: confirmError } = await confirm.select("name");
      if (confirmError) throw confirmError;
      changed += confirmed?.length ?? 0;
    }
    const fill = old && !old.blocked ? fillOf(old, it) : null;
    if (!fill) continue;
    // Each column only where it is still empty, so two reports arriving together cannot overwrite each other.
    for (const column of ["icon", "part"] as const) {
      const value = fill[column];
      if (!value) continue;
      const { data: updated, error: updateError } = await db
        .from("item_dict")
        .update({ [column]: value, updated_at: new Date().toISOString() })
        .eq("name", it.name)
        .eq("blocked", false)
        .eq(column, "")
        .select("name");
      if (updateError) throw updateError;
      changed += updated?.length ?? 0;
    }
  }
  // Read again after the writes: a name that was blocked (or made as a blocked row) in between was not taken.
  const { data: after, error: afterError } = await db
    .from("item_dict")
    .select("name")
    .in("name", items.map((it) => it.name))
    .eq("blocked", false);
  if (afterError) throw afterError;
  return { changed, added, taken: (after ?? []).map((row) => row.name as string) };
}

/**
 * Rows no visitor but the first is served yet: not confirmed by a second address, not checked by the admin, not
 * blocked. For the admin page's "확인 전" view; the admin's "확인함" serves a row from then on. null = it could not be
 * read (the database is away, or migration 020 has not run).
 */
export async function unconfirmedNames(): Promise<string[] | null> {
  const out: string[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await supabaseAdmin()
      .from("item_dict")
      .select("name")
      .eq("confirmed", false)
      .is("checked_at", null)
      .eq("blocked", false)
      .order("name")
      .range(from, from + PAGE - 1);
    if (error) return null;
    for (const row of data ?? []) out.push(row.name as string);
    if (!data || data.length < PAGE) break;
  }
  return out;
}
