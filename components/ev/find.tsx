"use client";

// 상위 % ⇄ 메소 on the expected-value tabs (user, 2026-12-06). Its own file: the pages that only borrow the number
// fields of ui.tsx (강화 기록, 분배금, MVP) do not load it.
import { useState, type ReactNode } from "react";
import { ArrowLeftRight, ChevronDown } from "lucide-react";
import { NumberField } from "@/components/ev/ui";
import { Reveal } from "@/components/ui/reveal";
import { drawnAt, drawnShare, luckWord, seeded, shareWithin, triesAt } from "@/lib/ev/luck";
import { koreanUnits } from "@/lib/format";
import { parseNum } from "@/lib/number-text";
import { useStored } from "@/lib/use-stored";
import { cn } from "@/lib/utils";

/** What a find row needs: the amount a share stays within, the share that stays within an amount, the tries of a share. */
export type Finder = { atShare: (q: number) => number; shareAt: (amount: number) => number; triesAt?: (q: number) => number };

/** A finder for one roll repeated: `price` meso a roll (0 = count the rolls instead). */
export const geometricFinder = (p: number, cap: number, price: number): Finder => ({
  atShare: (q) => triesAt(p, q, cap) * (price || 1),
  shareAt: (amount) => shareWithin(p, Math.floor(amount / (price || 1) + 1e-9), cap),
  triesAt: (q) => triesAt(p, q, cap),
});

/** A finder from `n` draws of what it costs (fixed per `key`: the same numbers on every visit). */
export function drawnFinder(draw: (rand: () => number) => number, key: string, n = 4000): Finder {
  const rand = seeded(key);
  const xs = Float64Array.from({ length: n }, () => draw(rand)).sort();
  return { atShare: (q) => drawnAt(xs, n, q), shareAt: (amount) => drawnShare(xs, n, amount) };
}

const shareInput = (q: number) => String(+(q * 100).toFixed(q < 0.01 ? 2 : 1));

/**
 * 상위 % ⇄ 메소 under a result (user, 2026-12-06 — A안): typing either side fills the other. Meso is typed in 억;
 * without a price (`unit` = the count's word) the other side is the count. Not kept: a look-up, not a setting.
 * Goes inside FindToggle.
 */
export function FindRow({ finder, unit = "억", tries = "번", lead }: { finder: Finder; unit?: string; tries?: string; lead?: ReactNode }) {
  const [typed, setTyped] = useState({ side: "share" as "share" | "amount", text: "" });
  const scale = unit === "억" ? 1e8 : 1;
  const n = parseNum(typed.text, NaN);
  let q: number | null = null;
  let amount = 0;
  if (n > 0) {
    if (typed.side === "share") {
      q = Math.min(n, 99.99) / 100;
      amount = finder.atShare(q);
    } else {
      amount = n * scale;
      q = finder.shareAt(amount);
    }
  }
  const shareText = typed.side === "share" ? typed.text : q === null ? "" : shareInput(q);
  // Rounded up: 0.425억 shown as 0.42억 would not buy the one roll it stands for (Codex review, 2026-12-06).
  const toText = (v: number) => (Number.isFinite(v) ? String(Math.ceil((v / scale) * 100 - 1e-6) / 100) : "");
  const amountText = typed.side === "amount" ? typed.text : q === null ? "" : toText(amount);
  // The examples are one real pair: 상위 25% and what it takes here.
  const example = toText(finder.atShare(0.25));
  const field = "min-w-0 flex-1 whitespace-nowrap";
  return (
    // A wide row (832px and up: the star force strip under its table, from a 1280px window) puts everything on one line.
    <div className="@container">
      <div className="flex flex-col gap-2 @min-[52rem]:flex-row @min-[52rem]:items-center @min-[52rem]:gap-5">
      {lead}
      <div className="flex items-center gap-2 @min-[52rem]:w-[26rem] @min-[52rem]:flex-none">
        <label className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px] text-muted-foreground">
          상위
          <NumberField value={shareText} onChange={(text) => setTyped({ side: "share", text })} label="상위 퍼센트" suffix="%" decimal placeholder="25" className={field} inputClassName="w-full" />
        </label>
        <ArrowLeftRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <NumberField
          value={amountText}
          onChange={(text) => setTyped({ side: "amount", text })}
          label={unit === "억" ? "메소 (억)" : `${tries === "개" ? "개수" : "횟수"}`}
          suffix={unit === "억" ? "억 메소" : unit}
          decimal={scale > 1}
          placeholder={example}
          className={field}
          inputClassName="w-full"
        />
      </div>
      <p className="flex justify-between gap-2 text-[11px] text-muted-foreground @min-[52rem]:flex-1" aria-live="polite">
        {q === null ? (
          "한쪽을 적으면 다른 쪽을 채움"
        ) : q <= 0 ? (
          "이 안에 끝내는 사람 없음"
        ) : (
          <>
            {finder.triesAt && (
              <span>
                <b className="font-num text-foreground">{koreanUnits(finder.triesAt(q))}</b>
                {tries} 안에 끝
              </span>
            )}
            <span className="ml-auto font-semibold">{luckWord(q)}</span>
          </>
        )}
      </p>
      </div>
    </div>
  );
}

/**
 * "상위 % 찾기", folded (user, 2026-12-06: the open rows on every tab made the page busy). What is inside is only made
 * when it opens, so a closed one costs nothing (the star force spread, the ability draws). Open or closed is kept for
 * every tab at once. `onPage` = a tile of its own on the page, else the last line of a card.
 */
export function FindToggle({ onPage, children }: { onPage?: boolean; children: ReactNode }) {
  const [open, setOpen] = useStored("ev:findOpen", false);
  return (
    <div className={cn("flex flex-col", onPage ? "tile px-4 py-2" : "border-t border-border pt-2")}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="relative -mx-1 flex h-8 w-fit items-center gap-1 rounded-md px-1 text-[13px] font-semibold text-muted-foreground outline-none after:absolute after:inset-x-0 after:-inset-y-1 hover:text-foreground focus-visible:ring-3 focus-visible:ring-focus"
      >
        상위 % 찾기
        <ChevronDown className={cn("size-4 transition-[rotate] duration-200 ease-out", open && "rotate-180")} aria-hidden="true" />
      </button>
      <Reveal open={open} className={onPage ? "pt-1 pb-2" : "pt-1"}>
        {open && children}
      </Reveal>
    </div>
  );
}
