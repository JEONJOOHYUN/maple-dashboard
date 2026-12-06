"use client";

import { lazy, Suspense } from "react";
import { SlidersHorizontal } from "lucide-react";
import { formatNumber } from "@/lib/format";
import type { PriceInput } from "@/lib/income/records";
import type { PricesNow } from "@/lib/income/server";
import { eok } from "@/lib/format";
import { useStandIn } from "./stand-in";

export type PriceSettingsProps = { prices: PricesNow; onSave: (input: PriceInput) => Promise<boolean> };

/** The button's look, the same on the stand-in and on the popover's own trigger. */
export const PRICE_TRIGGER =
  "relative inline-flex h-8 items-center gap-1.5 tile-sm px-2.5 text-[13px] whitespace-nowrap text-foreground outline-none after:absolute after:inset-x-0 after:-inset-y-1 hover:bg-muted focus-visible:ring-3 focus-visible:ring-focus";

/** What the button says: what is set. */
export function PriceFace({ prices }: { prices: PricesNow }) {
  return (
    <>
      <SlidersHorizontal className="size-3.5" aria-hidden="true" />
      가격 설정
      <span className="font-num text-muted-foreground max-sm:hidden">
        조각 {eok(prices.shardPrice)} · 1억당 {formatNumber(prices.wonPerEok)}원
      </span>
    </>
  );
}

// The popover (Base UI Popover with floating-ui and its focus handling, about 28KB gzip with what it brings) comes in
// its own file, asked for when the button first shows: /income's first load does not carry it. Meanwhile a button
// that looks the same stands in its place and keeps a press (stand-in.ts).
const Working = lazy(() => import("./price-settings-popover"));

/**
 * The prices the next records are made with: one button that says what is set and opens a small window. An empty
 * field follows the site's value. Records already kept do not move (each day holds the prices it was made with).
 */
export function PriceSettings(props: PriceSettingsProps) {
  const { hand, props: standIn } = useStandIn();
  return (
    <Suspense
      fallback={
        <button {...standIn} className={PRICE_TRIGGER}>
          <PriceFace prices={props.prices} />
        </button>
      }
    >
      <Working {...props} hand={hand} />
    </Suspense>
  );
}
