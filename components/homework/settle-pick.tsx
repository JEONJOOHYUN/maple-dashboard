"use client";

import { useEffect } from "react";
import { settleFirstPick } from "@/app/homework/actions";

/**
 * Drawn while the member's pick is not kept with the account yet (a first visit), or while this browser still
 * holds the pick cookie of before (lib/homework/pick.ts): once the page is open, the server keeps the pick and
 * takes the cookie away (a page cannot while it renders).
 */
export function SettlePick() {
  useEffect(() => {
    // Not this time: the page shows the same characters as before, and the next visit asks again.
    settleFirstPick().catch(() => {});
  }, []);
  return null;
}
