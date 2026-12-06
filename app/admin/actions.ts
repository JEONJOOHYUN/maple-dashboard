"use server";

// The admin page's calls. Each checks the admin again here: the page being hidden from others is not the lock.
import { refresh, updateTag } from "next/cache";
import { addAdmin, getAdmin, removeAdmin, type AdminChange } from "@/lib/auth/admin";
import { ITEM_DICT_TAG, unconfirmedNames } from "@/lib/enhance/dict-server";
import { TEN_MINUTES, allowAttempt } from "@/lib/rate-limit";
import { SITE_VALUES_TAG, applyChanges, type ApplyResult } from "@/lib/site-values/server";

/**
 * Applies the changed cells and dictionary rows for every visitor. `changes` = [{ key, from, to }]: `from` is what
 * the admin saw, so a cell someone else changed in between is refused ("stale") instead of overwritten.
 * `checks` = names of dictionary rows the admin looked at and left as they are.
 */
export async function applySiteValues(note: unknown, changes: unknown, checks: unknown = []): Promise<ApplyResult | "denied" | "limited"> {
  const admin = await getAdmin();
  if (!admin) return "denied";
  if (!(await allowAttempt([{ name: "admin:apply", value: admin.id, max: 60, windowSeconds: TEN_MINUTES }]))) return "limited";
  const result = await applyChanges({ id: admin.id, name: admin.name }, typeof note === "string" ? note : "", changes, checks);
  if (result === "ok") {
    // Every screen built with the old values is built again on its next visit, and the next dictionary lookup
    // reads the corrected rows.
    updateTag(SITE_VALUES_TAG);
    updateTag(ITEM_DICT_TAG);
    refresh();
  }
  return result;
}

/**
 * Names of dictionary rows only their first reporter is served (no second address agreed yet, no admin checked
 * them), for the dictionary's "확인 전" view. Asked once when the page opens. null = not an admin, over the limit,
 * or not readable (before migration 020): the page then shows no such marks.
 */
export async function unconfirmedDict(): Promise<string[] | null> {
  const admin = await getAdmin();
  if (!admin) return null;
  if (!(await allowAttempt([{ name: "admin:dict", value: admin.id, max: 60, windowSeconds: TEN_MINUTES }]))) return null;
  return unconfirmedNames();
}

/** The adding and the taking out of admins share one count (same form, same kind of work). */
const people = (id: string) => [{ name: "admin:people", value: id, max: 20, windowSeconds: TEN_MINUTES }];

/** An owner adds a member as an admin, by the address they sign in with. */
export async function addSiteAdmin(email: unknown, name: unknown): Promise<AdminChange> {
  const admin = await getAdmin();
  if (!admin) return "denied";
  // The address is looked up among the accounts: counted, so the form cannot be used to try addresses out.
  if (!(await allowAttempt(people(admin.id)))) return "failed";
  const result = await addAdmin(admin, email, name);
  if (result === "ok") refresh();
  return result;
}

/** An owner takes an editor out of the admins. */
export async function removeSiteAdmin(id: unknown): Promise<AdminChange> {
  const admin = await getAdmin();
  if (!admin) return "denied";
  if (!(await allowAttempt(people(admin.id)))) return "failed";
  const result = await removeAdmin(admin, id);
  if (result === "ok") refresh();
  return result;
}
