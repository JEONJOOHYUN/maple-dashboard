"use server";

// The shared item dictionary, as the 강화 기록 page reaches it. Item facts only (name · level · icon code · part):
// the key, character names and the history itself stay in the visitor's browser.
// Both actions answer quietly when the database is down or the table is not there yet: the page works without them.
import { updateTag } from "next/cache";
import { allowAttempt, clientIp, tag } from "@/lib/rate-limit";
import { cleanNames, cleanReport, type Dict } from "@/lib/enhance/dict";
import { DICT_WRITES, ITEM_DICT_TAG, lookupDict, saveDict } from "@/lib/enhance/dict-server";

/**
 * Reports one address may send in an hour, items one address may send in a day, and items all visitors together
 * may send in a day. A browser sends at most 4 reports of 50 items for one load of its records, and only items the
 * dictionary does not serve it yet, so 500 a day is room for two full loads and a few more.
 */
const REPORTS_PER_HOUR = 30;
const ITEMS_PER_ADDRESS_DAY = 500;
const ITEMS_PER_DAY = 5000;
const DAY_SECONDS = 86_400;
/**
 * Lookups one address may make in 10 minutes. A board asks once when its records are loaded (each name at most once
 * a day), so a person opening both boards on every refresh stays far below; a script asking for the whole table
 * name by name does not.
 */
const LOOKUPS_PER_10_MIN = 240;

/**
 * What the dictionary knows about these item names (names it does not know, or that were taken out of it, are left
 * out). null = it could not be read: the browser then keeps what it has instead of taking "nothing" as the answer.
 */
export async function lookupItems(names: unknown): Promise<Dict | null> {
  const list = cleanNames(names);
  if (list.length === 0) return {};
  try {
    // Over the limit (or the counter down) = not read: the browser keeps what it has and asks again later.
    if (!(await allowAttempt([{ name: "dict:look", value: await clientIp(), max: LOOKUPS_PER_10_MIN, windowSeconds: 600 }]))) return null;
    return await lookupDict(list);
  } catch (e) {
    console.error("item_dict lookup failed", e);
    return null;
  }
}

/**
 * Item facts a browser found. Returns the names the dictionary holds of them (a name taken out of the dictionary is
 * not among them), or false when nothing was taken (bad input, over the limit, database down, not the live site).
 */
export async function reportItems(items: unknown): Promise<string[] | false> {
  const list = cleanReport(items);
  if (list.length === 0 || !DICT_WRITES) return false;
  try {
    // Counted before the write. The address first: a report it refuses must not use up the allowance everyone
    // shares. Both day totals are counted by items, so one address cannot fill the table through many small reports
    // either. A counter that fails means no write (allowAttempt answers false).
    const ip = await clientIp();
    const mine = [
      { name: "dict:ip", value: ip, max: REPORTS_PER_HOUR, windowSeconds: 3600 },
      { name: "dict:ip-day", value: ip, max: ITEMS_PER_ADDRESS_DAY, windowSeconds: DAY_SECONDS, add: list.length },
    ];
    if (!(await allowAttempt(mine))) return false;
    if (!(await allowAttempt([{ name: "dict:day", value: "all", max: ITEMS_PER_DAY, windowSeconds: DAY_SECONDS, add: list.length }]))) return false;
    // The reporter is kept as a tag of the address (the same one the counters use), only to tell a second address
    // from the first: a row is served to others once two different addresses agree on it.
    const { changed, taken } = await saveDict(list, tag(ip));
    // Read-your-own-writes: the next lookup sees what was just saved.
    if (changed > 0) updateTag(ITEM_DICT_TAG);
    return taken;
  } catch (e) {
    console.error("item_dict report failed", e);
    return false;
  }
}
