"use client";

import { useEffect, useState } from "react";
import { myWeek, type MyWeek } from "@/app/actions";
import { IntentLink } from "@/components/intent-link";
import { syncMemberHint } from "@/lib/auth/member-hint";
import { cn } from "@/lib/utils";

const ROW = "flex items-baseline justify-between gap-3 rounded-[10px] bg-black/45 px-3 py-2 ring-1 ring-white/10 outline-none ring-inset hover:bg-black/60 focus-visible:ring-3 focus-visible:ring-focus";
const LABEL = "text-xs font-semibold whitespace-nowrap text-muted-foreground";

/** A member's own week, asked for once the tile is on the page (it is drawn only for a signed-in visitor). */
export function MyWeekLines() {
  const [week, setWeek] = useState<MyWeek | "failed" | null>(null);
  useEffect(() => {
    // The header's mark of a sign-in (lib/auth/member-hint.ts): a visitor without it is not asked about.
    if (!document.documentElement.dataset.member) return;
    let live = true;
    (async () => {
      const kept = await myWeek().catch(() => "failed" as const);
      if (!live) return;
      // Not signed in after all: the server took the stale mark away, and the page goes back to a visitor's tile.
      if (kept === "guest") return syncMemberHint();
      setWeek(kept === "same" ? "failed" : kept);
      // Then with the boss records brought up to now; whatever goes wrong there, what is on the tile stays.
      const fresh = await myWeek(true).catch(() => "failed" as const);
      if (live && typeof fresh !== "string") setWeek(fresh);
    })();
    return () => void (live = false);
  }, []);
  const value = (pick: (w: MyWeek) => string) =>
    week === null ? <span className="inline-block h-5 w-14 animate-pulse rounded bg-white/10 align-middle" /> : typeof week === "string" ? <span className="text-xs text-muted-foreground">못 불러옴</span> : <b className="font-num text-xl leading-none">{pick(week)}</b>;
  return (
    <ul className="relative flex w-[58%] max-w-[260px] min-w-[200px] flex-col gap-1.5">
      <li>
        <IntentLink href="/homework" className={cn(ROW, "bg-primary/20 ring-primary/50 hover:bg-primary/30")}>
          <span className={cn(LABEL, "text-primary-text")}>숙제 현황</span>
          <span className="text-xs font-semibold whitespace-nowrap text-primary-text">보기 →</span>
        </IntentLink>
      </li>
      <li>
        <IntentLink href="/income" className={ROW}>
          <span className={LABEL}>사냥 수익</span>
          <span className="whitespace-nowrap">{value((w) => w.hunt)}</span>
        </IntentLink>
      </li>
      <li>
        <IntentLink href="/revenue" className={ROW}>
          <span className={LABEL}>보스 수익</span>
          <span className="whitespace-nowrap">{value((w) => w.boss)}</span>
        </IntentLink>
      </li>
    </ul>
  );
}
