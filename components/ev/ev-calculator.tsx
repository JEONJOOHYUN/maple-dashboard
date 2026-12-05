"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { PageHeader } from "@/components/page-header";
import { StarforceTab } from "@/components/ev/starforce-tab";
import { pickWithArrows } from "@/components/ui/roving";
import { Spinner } from "@/components/ui/spinner";
import type { ClassAbility } from "@/lib/ev/ability-classes";
import { cn } from "@/lib/utils";

// Star force is the tab the page opens on, so it stays in the first download. The other four (and the 110KB option
// table behind 잠재능력) are fetched the first time their tab is opened; a tab is warmed as soon as the pointer or
// the focus reaches it, so the wait below is rarely seen.
const load = {
  potential: () => import("@/components/ev/potential-tab"),
  flame: () => import("@/components/ev/flame-tab"),
  soul: () => import("@/components/ev/soul-tab"),
  ability: () => import("@/components/ev/ability-tab"),
};
// Tall enough that the page under the tab row does not collapse to a sliver while the tab arrives.
const tabWait = () => (
  <div className="grid min-h-96 place-items-center text-muted-foreground">
    <Spinner />
  </div>
);
const PotentialTab = dynamic(() => import("@/components/ev/potential-tab").then((m) => m.PotentialTab), { loading: tabWait });
const FlameTab = dynamic(() => import("@/components/ev/flame-tab").then((m) => m.FlameTab), { loading: tabWait });
const SoulTab = dynamic(() => import("@/components/ev/soul-tab").then((m) => m.SoulTab), { loading: tabWait });
const AbilityTab = dynamic(() => import("@/components/ev/ability-tab").then((m) => m.AbilityTab), { loading: tabWait });

const TABS = [
  { id: "starforce", label: "스타포스" },
  { id: "potential", label: "잠재능력" },
  { id: "flame", label: "추가옵션" },
  { id: "soul", label: "소울" },
  { id: "ability", label: "어빌리티" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** Starts fetching a tab's code before it is pressed; the bundler hands back the same chunk to `dynamic` later. */
const warm = (id: TabId) => {
  // A failed warm-up is not an error to show: opening the tab asks for the chunk again.
  if (id !== "starforce") load[id]().catch(() => {});
};

export function EvCalculator({ abilityClasses }: { abilityClasses: ClassAbility[] }) {
  const [tab, setTab] = useState<TabId>("starforce");

  return (
    <div className="flex flex-col gap-2">
      {/* One description for every tab so switching tabs never moves the tab row. */}
      <PageHeader title="기댓값 계산기" description="목표까지 평균 메소 · 횟수 (넥슨 공식 확률)" />
      {/* An arrow, Home or End moves to a tab and opens it; Tab then goes on into the calculator. */}
      <div role="tablist" aria-label="계산 종류" onKeyDown={pickWithArrows} className="grid grid-cols-5 gap-0.5 rounded-xl bg-muted p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`ev-tab-${t.id}`}
            aria-selected={tab === t.id}
            tabIndex={tab === t.id ? 0 : -1}
            aria-controls="ev-panel"
            onClick={() => setTab(t.id)}
            onPointerEnter={() => warm(t.id)}
            onFocus={() => warm(t.id)}
            data-tip={t.label}
            className={cn(
              "h-10 min-w-0 truncate rounded-lg text-[13px] transition-[background-color,color,box-shadow,scale] duration-150 ease-out active:scale-[0.96] sm:text-sm",
              // The transparent border is the tab's edge where shadows are not drawn (forced colours); it takes its 1px
              // from the padding.
              tab === t.id ? "border border-transparent bg-card px-[3px] font-bold text-primary-text shadow-tile" : "px-1 text-muted-foreground hover:text-foreground"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div id="ev-panel" role="tabpanel" aria-labelledby={`ev-tab-${tab}`}>
        {tab === "starforce" && <StarforceTab />}
        {tab === "potential" && <PotentialTab />}
        {tab === "flame" && <FlameTab />}
        {tab === "soul" && <SoulTab />}
        {tab === "ability" && <AbilityTab classes={abilityClasses} />}
      </div>
    </div>
  );
}
