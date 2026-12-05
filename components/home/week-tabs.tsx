"use client";

import { useId, type ReactNode } from "react";
import { pickWithArrows } from "@/components/ui/roving";
import { useStored } from "@/lib/use-stored";
import { cn } from "@/lib/utils";
import { TAB, TABLIST, TABS_BOX } from "./my-week-rows";

const TABS = [
  { id: "homework", label: "숙제" },
  { id: "money", label: "수익" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/**
 * The two faces of the home page's "이번 주 내 메이플" tile (user, 2026-12-05: C of the homework mock-ups, kept on
 * the boss picture): this week's homework, or this week's money. The face picked last is kept in this browser.
 * One stop for Tab; the arrows move between the two, as everywhere on the site (components/ui/roving.ts).
 */
export function WeekTabs({ homework, money }: { homework: ReactNode; money: ReactNode }) {
  const [stored, setTab] = useStored<Tab>("home:weekTab", "homework");
  // A hand-edited or old value falls back to the homework face.
  const tab: Tab = stored === "money" ? "money" : "homework";
  const id = useId();
  return (
    <div className={TABS_BOX}>
      <div role="tablist" aria-label="이번 주 내 메이플 보기" onKeyDown={pickWithArrows} className={TABLIST}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${id}-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`${id}-panel`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            className={cn(TAB, tab === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`}>
        {tab === "homework" ? homework : money}
      </div>
    </div>
  );
}
