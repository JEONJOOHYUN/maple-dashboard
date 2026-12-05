"use client";

import { useEffect, useState } from "react";
import { addDays, dayStart, kstDate } from "@/lib/kst";

/**
 * Today (KST) for a page that may stay open past midnight: it starts from the server's day and moves on at the next
 * KST midnight, and again when the tab comes back (a timer in a sleeping laptop or a hidden tab runs late). It never
 * goes back: a browser clock behind the server's does not undo the day the server gave.
 */
export function useKstToday(start: string): string {
  const [today, setToday] = useState(start);
  useEffect(() => {
    let day = start;
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      // A moment past the midnight that ends `day`: a timer that runs early only finds the same day and waits again.
      timer = window.setTimeout(roll, Math.max(0, dayStart(addDays(day, 1)) - Date.now()) + 100);
    };
    const roll = () => {
      const now = kstDate(Date.now());
      if (now > day) setToday((day = now));
      schedule();
    };
    const onShow = () => document.visibilityState === "visible" && roll();
    schedule();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [start]);
  // A newer day from the server (the page was refreshed) wins over the one counted here.
  return start > today ? start : today;
}
