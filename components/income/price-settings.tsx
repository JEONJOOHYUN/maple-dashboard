"use client";

import { useId, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { NumberField, parseNum } from "@/components/ev/ui";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { formatNumber } from "@/lib/format";
import { MAX_SHARD_PRICE, MAX_WON_PER_EOK } from "@/lib/income/calc";
import type { PriceInput } from "@/lib/income/records";
import type { PricesNow } from "@/lib/income/server";
import { mesoShort } from "./format";
import { NOT_SAVED, Problem, useSend } from "./parts";

const MAN = 10_000;

/**
 * The prices the next records are made with: one button that says what is set and opens a small window. An empty
 * field follows the site's value. Records already kept do not move (each day holds the prices it was made with).
 */
export function PriceSettings({ prices, onSave }: { prices: PricesNow; onSave: (input: PriceInput) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [shard, setShard] = useState("");
  const [won, setWon] = useState("");
  const { busy, failed, send, clear } = useSend();
  // Opening starts from what is kept, not from what was typed and left last time.
  const toggle = (next: boolean) => {
    if (next) {
      setShard(prices.own.shardPrice == null ? "" : String(prices.own.shardPrice / MAN));
      setWon(prices.own.wonPerEok == null ? "" : String(prices.own.wonPerEok));
      clear();
    }
    setOpen(next);
  };
  const input: PriceInput = { shardPrice: shard.trim() ? Math.round(parseNum(shard) * MAN) : null, wonPerEok: won.trim() ? Math.round(parseNum(won)) : null };
  const overShard = (input.shardPrice ?? 0) > MAX_SHARD_PRICE;
  const overWon = (input.wonPerEok ?? 0) > MAX_WON_PER_EOK;
  const [shardId, wonId, overId] = [useId(), useId(), useId()];
  const same = input.shardPrice === prices.own.shardPrice && input.wonPerEok === prices.own.wonPerEok;
  const save = async () => {
    // Over a limit, "저장" stays on and takes the focus to the field to fix (a11y audit 2026-12-05 #5).
    if (overShard || overWon) return document.getElementById(overShard ? shardId : wonId)?.focus();
    if (await send(() => onSave(input))) setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger className="relative inline-flex h-8 items-center gap-1.5 tile-sm px-2.5 text-[13px] whitespace-nowrap text-foreground outline-none after:absolute after:inset-x-0 after:-inset-y-1 hover:bg-muted focus-visible:ring-3 focus-visible:ring-focus">
        <SlidersHorizontal className="size-3.5" aria-hidden="true" />
        가격 설정
        <span className="font-num text-muted-foreground max-sm:hidden">
          조각 {mesoShort(prices.shardPrice)} · 1억당 {formatNumber(prices.wonPerEok)}원
        </span>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="가격 설정" className="w-72 gap-3.5 p-3.5">
        <label className="flex items-center justify-between gap-3 text-[13px]">
          <span>조각 1개</span>
          <NumberField id={shardId} invalid={overShard} describedBy={overShard ? overId : undefined} value={shard} onChange={setShard} label="솔 에르다 조각 1개, 만 메소" suffix="만" decimal placeholder={formatNumber(prices.site.shardPrice / MAN)} className="w-32" />
        </label>
        <label className="flex items-center justify-between gap-3 text-[13px]">
          <span>1억 메소</span>
          <NumberField id={wonId} invalid={overWon} describedBy={overWon ? overId : undefined} value={won} onChange={setWon} label="1억 메소, 원" suffix="원" placeholder={formatNumber(prices.site.wonPerEok)} className="w-32" />
        </label>
        <p className="text-xs text-pretty text-muted-foreground">비워 두면 사이트 기본값 · 이미 남긴 기록은 그대로</p>
        {(overShard || overWon) && <Problem id={overId}>조각은 10억 메소, 1억당은 10만 원까지</Problem>}
        {failed && <Problem>{NOT_SAVED}</Problem>}
        <Button className="font-bold" disabled={!!busy || same} onClick={save}>
          {busy ? <Spinner /> : "저장"}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
