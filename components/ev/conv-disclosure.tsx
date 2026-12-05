"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { arrowTurn } from "@/components/ev/ui";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";

/**
 * The "환산 기준" fold-out of the potential and flame tabs: closed it says whether the values are the defaults, open
 * it holds the fields (`children`) and a "기본값으로". Its own file, not ui.tsx: ui.tsx is on pages that never fold
 * anything (MVP · 핀볼 · 내 수익), and Reveal would come along with it.
 * `aside` (shown while open) puts the title in a row with it, e.g. the flame tab's converted score.
 */
export function ConvDisclosure({
  title,
  open,
  onToggle,
  changed,
  onReset,
  aside,
  className,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  changed: boolean;
  onReset: () => void;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const toggle = (
    // A line of words to look at; the press area reaches 8px past it (as far as the fields under it).
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={cn(
        "relative flex items-center gap-1 text-[12px] font-bold after:absolute after:-inset-2 hover:text-primary-text",
        // Alone in the column it would stretch to the full width (and so would its press area).
        !aside && "self-start"
      )}
    >
      <ChevronDown size={14} className={cn("-ml-0.5 shrink-0", arrowTurn, open && "rotate-180")} aria-hidden="true" />
      {title}
      {!open && (
        <span className="font-normal text-muted-foreground transition-opacity duration-200 ease-out starting:opacity-0">
          · {changed ? "바꾼 값 사용 중" : "기본값"}
        </span>
      )}
    </button>
  );
  return (
    <div className={cn("flex flex-col gap-2 tile-sm p-2.5", className)}>
      {aside ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {toggle}
          {open && aside}
        </div>
      ) : (
        toggle
      )}
      <Reveal open={open} className="flex flex-col gap-2">
        {children}
        <span className="flex flex-wrap items-center justify-end gap-2 text-[11px] text-muted-foreground">
          <button type="button" onClick={onReset} className="relative rounded tile-edge px-2 py-0.5 whitespace-nowrap after:absolute after:-inset-2">
            기본값으로
          </button>
        </span>
      </Reveal>
    </div>
  );
}
