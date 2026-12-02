"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ItemImg } from "@/components/revenue/item-img";
import { focus } from "@/components/revenue/styles";
import { koreanUnits } from "@/lib/format";
import { ITEMS, type ItemId } from "@/lib/revenue/data";
import { cn } from "@/lib/utils";

/** One drop taken this week: what, where, by whom, how many shared it, and this character's share. */
export type LootLine = { key: string; id: ItemId; share: number; boss: string; diff: string; char: string; n: number; party: number };

/** Drops listed beside the best one; more open in a dialog (user 2026-12-02: a long week must not stretch the page). */
const SIDE = 4;

const where = (l: LootLine) => `${l.boss} ${l.diff} · ${l.char}${l.party > 1 ? ` · ${l.n}명` : ""}`;

function LootRow({ l }: { l: LootLine }) {
  const name = ITEMS[l.id].name;
  return (
    <div className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 rounded-xl bg-background px-2.5 py-2">
      <span className="grid size-10 place-items-center rounded-[11px] bg-muted">
        <ItemImg icon={ITEMS[l.id].icon} className="size-7" />
      </span>
      <span className="flex min-w-0 flex-col gap-px">
        <b className="truncate text-[13px]" data-tip={name}>{name}</b>
        <span className="truncate text-xs text-muted-foreground">{where(l)}</span>
      </span>
      <b className="font-num text-sm whitespace-nowrap">+{koreanUnits(l.share)}</b>
    </div>
  );
}

/**
 * This week's drops (user 2026-12-02 "먹은 것 보여 주면 뿌듯하잖아", 안 C): the best one large, the next few beside it,
 * every one in a dialog when there are more. Most valuable first; nothing at all in a week with none.
 */
export function Loot({ lines }: { lines: LootLine[] }) {
  const [all, setAll] = useState(false);
  if (!lines.length) return null;
  const [best, ...rest] = lines;
  const total = lines.reduce((a, l) => a + l.share, 0);
  return (
    <section className="grid gap-4 tile p-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:p-5">
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-[radial-gradient(120%_90%_at_50%_30%,color-mix(in_oklab,var(--primary)_26%,transparent),var(--background)_72%)] px-4 py-6 text-center shadow-[inset_0_0_0_1.5px_color-mix(in_oklab,var(--primary)_55%,transparent)]">
        <span className="text-xs font-bold text-primary-text">이번 주 최고 득템</span>
        <span className="grid size-[104px] place-items-center rounded-[26px] bg-background/60">
          <ItemImg icon={ITEMS[best.id].icon} className="size-[72px] [image-rendering:pixelated]" />
        </span>
        <b className="text-xl text-balance">{ITEMS[best.id].name}</b>
        <span className="text-xs text-muted-foreground">{where(best)}</span>
        <b className="font-num text-[22px] text-primary-text">+{koreanUnits(best.share)}</b>
      </div>
      <div className="flex min-w-0 flex-col gap-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-0.5 lg:pt-1">
          <h2 className="text-[17px] font-bold">
            이번 주 득템 <span className="font-num text-[15px] text-muted-foreground">{lines.length}</span>
          </h2>
          <span className="text-[13px] text-muted-foreground">
            내 몫 <b className="font-num text-lg text-primary-text">+{koreanUnits(total)}</b>
          </span>
        </div>
        {rest.slice(0, SIDE).map((l) => (
          <LootRow key={l.key} l={l} />
        ))}
        {rest.length > SIDE && (
          <button type="button" onClick={() => setAll(true)} className={cn("min-h-10 rounded-xl text-[13px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground", focus)}>
            전체 {lines.length}개 보기
          </button>
        )}
      </div>
      <Dialog open={all} onOpenChange={setAll}>
        {/* The title and total stay put; only the list scrolls, however many drops (user 2026-12-02). */}
        <DialogContent className="flex flex-col gap-3 overflow-hidden sm:max-w-md">
          <div className="flex shrink-0 flex-col gap-0.5 pr-8">
            <DialogTitle className="text-base">이번 주 득템 {lines.length}개</DialogTitle>
            <DialogDescription>
              내 몫 <b className="font-num text-primary-text">+{koreanUnits(total)}</b> · 비싼 순
            </DialogDescription>
          </div>
          <div className="-mx-1 flex min-h-0 flex-col gap-1.5 overflow-y-auto overscroll-contain px-1">
            {lines.map((l) => (
              <LootRow key={l.key} l={l} />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
