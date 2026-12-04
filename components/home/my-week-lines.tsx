"use client";

import { useEffect, useState, type ReactNode } from "react";
import { myWeek, myWeekNow, type MyHomework, type MyWeek } from "@/app/actions";
import { IntentLink } from "@/components/intent-link";
import { syncMemberHint } from "@/lib/auth/member-hint";
import { cn } from "@/lib/utils";
import { LABEL, LIST, NUM, ROW, ROW_LEAD, ROW_PLAIN, UNIT } from "./my-week-style";
import { isMemberMarked } from "@/lib/auth/member-hint";

/** A member's lines are links: what a pointer or the keyboard adds to a line. */
const LINK = "outline-none focus-visible:ring-3 focus-visible:ring-focus";
const waiting = <span className="inline-block h-5 w-14 animate-pulse rounded bg-white/10 align-middle" />;

/** A member's own week, asked for once the tile is on the page (it is drawn only for a signed-in visitor). */
export function MyWeekLines() {
  const [week, setWeek] = useState<MyWeek | "failed" | null>(null);
  // undefined = not answered yet · null = nothing to count: the line is then only the way to the page.
  const [homework, setHomework] = useState<MyHomework | null>();
  useEffect(() => {
    // The header's mark of a sign-in (lib/auth/member-hint.ts): a visitor without it is not asked about.
    if (!isMemberMarked()) return;
    let live = true;
    (async () => {
      const kept = await myWeek().catch(() => "failed" as const);
      if (!live) return;
      // Not signed in after all: the server took the stale mark away, and the page goes back to a visitor's tile.
      if (kept === "guest") return syncMemberHint();
      setWeek(kept);
      // Then as of now (NEXON is asked); whatever goes wrong there, what is on the tile stays.
      const now = await myWeekNow().catch(() => "failed" as const);
      if (!live) return;
      if (now !== "failed" && now.week) setWeek(now.week);
      setHomework(now === "failed" ? null : now.homework);
    })();
    return () => void (live = false);
  }, []);
  const money = (pick: (w: MyWeek) => string) => (week === null ? waiting : week === "failed" ? <span className="text-xs text-muted-foreground">못 불러옴</span> : <b className={NUM}>{pick(week)}</b>);
  // Every value sits in the same wrapper, so a line is as tall with a number as while it waits.
  const line = (href: string, label: string, value: ReactNode, lead = false) => (
    <li>
      <IntentLink href={href} className={cn(ROW, LINK, lead ? [ROW_LEAD, "hover:bg-primary/30"] : [ROW_PLAIN, "hover:bg-black/60"])}>
        <span className={cn(LABEL, lead ? "text-primary-text" : "text-muted-foreground")}>{label}</span>
        <span className="whitespace-nowrap">{value}</span>
      </IntentLink>
    </li>
  );
  return (
    <ul className={LIST}>
      {line(
        "/homework",
        homework === null ? "숙제 현황" : "숙제 남은 캐릭터",
        homework === undefined ? (
          waiting
        ) : homework ? (
          <>
            <b className={cn(NUM, "text-primary-text")}>{homework.left}</b>
            <span className={UNIT}>/ {homework.all}명</span>
          </>
        ) : (
          <span className="text-xs font-semibold text-primary-text">보기 →</span>
        ),
        true
      )}
      {line("/income", "사냥 수익", money((w) => w.hunt))}
      {line("/revenue", "보스 수익", money((w) => w.boss))}
    </ul>
  );
}
