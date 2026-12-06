"use client";

import { useEffect, useState } from "react";
import { myWeek, myWeekNow, type MyWeek } from "@/app/actions";
import type { HomeworkLeft } from "@/lib/homework/model";
import { isMemberMarked, syncMemberHint } from "@/lib/auth/member-hint";
import { Lines, amount, homeworkLines, type Line } from "./my-week-rows";
import { WeekTabs } from "./week-tabs";

// Every value sits in the same wrapper, so a line is as tall with a number as while it waits.
const waiting = <span className="inline-block h-5 w-14 motion-safe:animate-pulse rounded bg-white/10 align-middle" />;
const WAITING_HOMEWORK: Line[] = ["일일 숙제", "주간 숙제", "주간 보스"].map((label) => ({ label, value: waiting, href: "/homework" }));
/** No numbers to say (lib/homework/model.ts homeworkLeft): the line is only the way to the page. */
const HOMEWORK_PAGE: Line[] = [{ label: "숙제 현황", value: <span className="text-xs font-semibold text-primary-text">보기 →</span>, lead: true, href: "/homework" }];

/** A member's own week, asked for once the tile is on the page (it is drawn only for a signed-in visitor). */
export function MyWeekLines() {
  const [week, setWeek] = useState<MyWeek | "failed" | null>(null);
  // undefined = not answered yet · null = nothing to count.
  const [homework, setHomework] = useState<HomeworkLeft | null>();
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
  const money = (pick: (w: MyWeek) => string) =>
    week === null ? waiting : week === "failed" ? <span className="text-xs text-muted-foreground">못 불러옴 → 새로 고침</span> : amount(pick(week));
  return (
    <WeekTabs
      homework={<Lines lines={homework === undefined ? WAITING_HOMEWORK : homework ? homeworkLines(homework, "/homework") : HOMEWORK_PAGE} />}
      money={
        <Lines
          lines={[
            { label: "사냥 수익", value: money((w) => w.hunt), href: "/income" },
            { label: "보스 수익", value: money((w) => w.boss), href: "/revenue" },
          ]}
        />
      }
    />
  );
}
