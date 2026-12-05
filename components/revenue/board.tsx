"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Pencil, RotateCw } from "lucide-react";
import { NumberField, parseNum } from "@/components/ev/ui";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Digits } from "@/components/ui/digits";
import { Reveal } from "@/components/ui/reveal";
import { Spinner } from "@/components/ui/spinner";
import { AUCTION_FEE_OPTIONS, type AuctionFee } from "@/lib/boss-split/boss-split-math";
import { koreanUnits } from "@/lib/format";
import { dayStart, kstClock, kstDate } from "@/lib/kst";
import {
  bossMoney,
  bossRows,
  doneOrder,
  cellLoot,
  cellPrice,
  dropShare,
  markKey,
  monthEnd,
  monthlyThisWeek,
  priceOf,
  splitKeys,
  takenId,
  typedPrices,
  untilReset,
  weekId,
  withParty,
  type Cell,
  type DropSplit,
  type Marks,
  type MoneyTerms,
  type Prices,
  type SchedulerState,
} from "@/lib/revenue/calc";
import { BOXES, CATEGORIES, DROPS, ITEMS, MATERIALS, iconSrc, isBox, item, maxParty, type Icon, type ItemId } from "@/lib/revenue/data";
import { hasPrice } from "@/lib/revenue/settings";
import { crystalTable, rewardPrices } from "@/lib/site-values/revenue";
import { useStored } from "@/lib/use-stored";
import { cn } from "@/lib/utils";
import { Face } from "@/components/revenue/face";
import { ItemImg } from "@/components/revenue/item-img";
import { Loot, type LootLine } from "@/components/revenue/loot";
import { SheetHead } from "@/components/revenue/sheet-head";
import { useSiteValues } from "@/components/site-values";
import { DIFF_STYLE, chip, focus, hoverRing, lineTile, openRing, pickedRing, sheetPanel } from "@/components/revenue/styles";
import { MissedLine } from "@/components/revenue/notice-lines";
import type { Char } from "@/components/revenue/use-data";
import type { RevenueSettings } from "@/components/revenue/use-settings";
import { SoftButton } from "@/components/ui/soft-button";

const won = (meso: number) => koreanUnits(meso);
/** A difficulty in its in-game banner colours. */
const DiffChip = ({ diff }: { diff: string }) => (
  <span className={chip} style={DIFF_STYLE[diff]}>
    {diff}
  </span>
);
const mutedChip = cn(chip, "bg-muted text-muted-foreground");

/** Every item that can be counted, with where it comes from, for the price list (data only: built once). */
const PRICE_ITEMS = (Object.keys(ITEMS) as ItemId[]).map((id) => {
  const from = new Set<string>();
  for (const [key, drops] of Object.entries(DROPS)) for (const d of drops) if (d === id || (isBox(d) && (BOXES[d].opts as string[]).includes(id))) from.add(key.split("|")[0]);
  const mat = Object.values(MATERIALS).find((m) => m.box === id);
  return { id, from: ITEMS[id].cat === "ring" ? "보스 반지 상자에서" : [...from].join(" · ") + (mat ? ` · ${mat.name} 10개 = 1상자` : "") };
});

let warmed = false;
/**
 * Fetches the pictures a character's sheet shows, once, when the pointer first reaches a character row: the first
 * sheet then slides in whole instead of filling in on the way (some fifty pictures were still loading).
 */
function warmPictures() {
  if (warmed) return;
  warmed = true;
  const icons: Icon[] = [...CATEGORIES.map((c) => c.icon), ...Object.values(ITEMS).map((i) => i.icon), ...Object.values(BOXES).map((b) => b.icon)];
  for (const src of new Set(icons.map(iconSrc))) new Image().src = src;
}

/** The tray of a row of choices, and one choice in it (the chosen one filled). */
const segBox = "flex w-max gap-[3px] rounded-[10px] bg-muted p-[3px]";
const segItem = (on: boolean) => cn("rounded-[7px]", on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground");

function Segmented({ options, value, onPick, size, text = String, label }: { options: readonly number[]; value: number; onPick: (n: number) => void; size: string; text?: (n: number) => string; label?: (n: number) => string }) {
  return (
    <div className={segBox}>
      {options.map((n) => (
        <button key={n} type="button" aria-label={label?.(n)} aria-pressed={n === value} onClick={() => onPick(n)} className={cn("font-num text-sm", size, focus, segItem(n === value))}>
          {text(n)}
        </button>
      ))}
    </div>
  );
}

/** A boss's party size, 1 … its cap, in a popover from `trigger` that closes on a pick. */
function PartyPick({ r, onPick, trigger, label, className }: { r: Row; onPick: (n: number) => void; trigger: ReactNode; label: string; className: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={className} aria-label={label}>
        {trigger}
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={`${r.boss} 파티원`} className="w-max gap-1.5 p-2">
        <span className="px-0.5 text-xs text-muted-foreground">파티원 · 최대 {r.cap}인</span>
        <Segmented options={Array.from({ length: r.cap }, (_, i) => i + 1)} value={r.party} onPick={(n) => (onPick(n), setOpen(false))} size="size-8" label={(n) => `${n}명`} />
      </PopoverContent>
    </Popover>
  );
}

/** A change to who shared one drop: undefined = left as it is, null = back to the whole party / even. */
type SplitChange = { n?: number | null; cut?: number | null };
const splitRow = "flex min-h-12 items-center justify-between gap-3";

/**
 * Who shared one drop (user 2026-12-02: one member sometimes takes it alone; 안 A = each row a label on the left and its
 * control on the right): how many (the whole party unless changed), this character's part (even, or typed), and what
 * it comes to, shared the split calculator's way.
 */
function SplitRows({ party, split, gross, fee, onSplit }: { party: number; split: DropSplit; gross: number; fee: number; onSplit: (c: SplitChange) => void }) {
  // The field shows the kept part, so a change from another device shows while the popover is open; only while it
  // is being edited does it hold what is typed (null = not being edited).
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? (split.cut !== null ? String(split.cut) : "");
  const setText = (t: string) => setDraft(t);
  const even = split.cut === null;
  return (
    <>
      <div className="flex flex-col border-t border-border px-1.5 pt-1">
        <div className={splitRow}>
          <span className="text-[13px] text-muted-foreground">나누는 인원</span>
          <Segmented options={Array.from({ length: party }, (_, i) => i + 1)} value={split.n} onPick={(n) => onSplit({ n: n === party ? null : n })} size={party > 4 ? "h-8 w-8" : "h-8 w-10"} label={(n) => `${n}명이 나눔`} />
        </div>
        {split.n > 1 && (
          <div className={splitRow}>
            <span className="text-[13px] text-muted-foreground">내 몫</span>
            <div className={segBox} role="group" aria-label="내 몫">
              <button type="button" aria-pressed={even} onClick={() => (setDraft(null), onSplit({ cut: null }))} className={cn("h-8 w-16 text-[13px] font-semibold", focus, segItem(even))}>
                균등
              </button>
              <label className={cn("grid h-8 w-16 place-items-center focus-within:ring-3 focus-within:ring-focus", segItem(!even))} onFocus={() => setDraft(text)} onBlur={() => setDraft(null)}>
                <NumberField
                  value={text}
                  onChange={(t) => {
                    if (!t.trim()) return setText(""), onSplit({ cut: null });
                    // Digits only (no sign, no point): above 100 is held at 100, so the field and the sum never differ.
                    const n = Math.min(100, Math.round(parseNum(t)));
                    setText(String(n));
                    onSplit({ cut: n });
                  }}
                  label="내 몫, 퍼센트"
                  placeholder="직접"
                  suffix={even ? undefined : "%"}
                  className="gap-px text-sm font-bold text-inherit"
                  inputClassName="h-8 w-8 rounded-none border-0 bg-transparent px-0 text-[14px] text-inherit placeholder:text-[13px] placeholder:font-semibold placeholder:text-muted-foreground focus:ring-0"
                />
              </label>
            </div>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 rounded-[10px] bg-muted px-3.5 py-3">
        <span className="text-xs text-muted-foreground">받는 몫 · 수수료 뒤</span>
        <b className="font-num text-base text-primary-text">+{won(dropShare(gross, split, fee))}</b>
      </div>
    </>
  );
}

/** The corner tag of a drop not shared by the whole party evenly. */
function splitTag(split: DropSplit, party: number): string | null {
  if (party < 2) return null;
  if (split.n === 1) return "1명";
  if (split.cut !== null) return `${split.cut}%`;
  return split.n < party ? `${split.n}명` : null;
}

type Row = {
  boss: string;
  diff: string;
  key: string;
  monthly: boolean;
  done: boolean;
  /** A monthly boss cleared before this week: shown, not counted. */
  earlier: boolean;
  price: number | null;
  party: number;
  cap: number;
  share: number;
  cells: Cell[];
  /** The checked drops this character ends with (no material). */
  drops: number;
  reward: number;
  material: number;
};
/** `monthly` = the month's one monthly boss: cleared this month (any week), on the scheduler still to do, or neither. */
type CharView = { c: Char; state: SchedulerState | null | undefined; done: Row[]; left: Row[]; crystal: number; reward: number; leftSum: number; weeklyDone: number; limit: number; monthly: "done" | "yet" | "none" };

/** The boss revenue of the picked characters this week. */
export function Board({
  chars,
  states,
  prev,
  faces,
  loadedAt,
  now,
  onRefresh,
  settings,
}: {
  chars: Char[];
  states: Record<string, SchedulerState | null>;
  /** The scheduler on the last day of last week, for monthly bosses. */
  prev: Record<string, SchedulerState | null>;
  /** Look pictures by ocid. */
  faces: Record<string, string>;
  loadedAt: number;
  now: number;
  onRefresh: () => void;
  /** Party sizes, prices and checked rewards: kept in this browser, or with a member's account. */
  settings: RevenueSettings;
}) {
  // Auction fee the drops are sold with, shared like the split calculator (its default first).
  const { party, setParty, got, setGot, priceText, setPriceText, withMat, setWithMat, fee: feeStored, setFee } = settings;
  const fee: AuctionFee = (AUCTION_FEE_OPTIONS as readonly number[]).includes(feeStored) ? (feeStored as AuctionFee) : AUCTION_FEE_OPTIONS[0];
  const [pricesOpen, setPricesOpen] = useStored<boolean>("revenue:pricesOpen", false);
  // A character's bosses open in a side sheet (user 2026-11-24, instead of rows opening one by one down the page).
  // `sheetId` stays after closing, so the sheet keeps its content while it leaves.
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());
  const week = weekId(now);
  const marks: Marks = useMemo(() => (got.week === week ? got.marks : {}), [got, week]);
  /** Checks (and who shared a drop) of this week: undefined takes an entry out. */
  const setMarks = (set: MarkSet) =>
    setGot((prev) => {
      const base = prev.week === week ? { ...prev.marks } : {};
      for (const [k, v] of Object.entries(set)) {
        if (v === undefined) delete base[k];
        else base[k] = v;
      }
      return { week, marks: base };
    });
  // The site's default prices (the admin page changes them), with what this visitor typed laid over them.
  const values = useSiteValues();
  const basePrices = rewardPrices(values);
  const crystals = crystalTable(values);
  // Only fields with a digit: one holding just "." is still the default, not a price of 0.
  const typed: Prices = useMemo(() => typedPrices(Object.fromEntries(Object.entries(priceText).filter(([, t]) => hasPrice(t)))), [priceText]);
  const prices: Prices = useMemo(() => ({ ...basePrices, ...typed }), [basePrices, typed]);
  const changed = Object.keys(typed).length;

  // The clock ticks every 30 s; whether a monthly clear counts this week only moves with the KST day, so the rows
  // are worked out again once a day rather than on every tick.
  const day = dayStart(kstDate(now));
  const terms: MoneyTerms = useMemo(() => ({ party, marks, prices, crystals, withMaterial: withMat, fee }), [party, marks, prices, crystals, withMat, fee]);
  const views: CharView[] = useMemo(
    () =>
      chars.map((c) => {
        const state = states[c.ocid];
        // A monthly boss cleared before this week still shows (user 2026-11-24), at the end and without money: its
        // crystal and drops belong to the week it was cleared. Not known yet (last week's scheduler not here): left out.
        const rows: Row[] = bossRows(state).flatMap((r) => {
          const thisWeek = r.monthly && r.done ? monthlyThisWeek(r.boss, prev[c.ocid], day) : true;
          if (thisWeek === null) return [];
          const earlier = !thisWeek;
          const m = bossMoney(c.ocid, r, terms);
          const material = earlier ? 0 : m.material;
          const counted = r.done && !earlier;
          const drops = counted ? m.drops : 0;
          return [{ ...r, earlier, price: m.price, party: m.party, cap: maxParty(r.boss), share: earlier ? 0 : m.share, cells: m.cells, drops, reward: counted ? drops + material : 0, material }];
        });
        const done = doneOrder(rows.filter((r) => r.done));
        const left = rows.filter((r) => !r.done).sort((a, b) => b.share - a.share);
        return {
          c,
          state,
          done,
          left,
          crystal: done.reduce((a, r) => a + r.share, 0),
          reward: done.reduce((a, r) => a + r.reward, 0),
          leftSum: left.reduce((a, r) => a + r.share, 0),
          weeklyDone: done.filter((r) => !r.monthly).length,
          limit: state?.weekly_boss_clear_limit_count ?? 12,
          // From this week's answer itself: whether the month's clear is done does not wait for last week's scheduler
          // (a row left out above until it is known would read as not done).
          monthly: bossRows(state).some((r) => r.monthly && r.done) ? "done" : left.some((r) => r.monthly) ? "yet" : "none",
        };
      }),
    [chars, states, prev, day, terms]
  );
  // This week's drops, most valuable first (the loot card).
  const loot: LootLine[] = useMemo(
    () =>
      views
        .flatMap((v) =>
          v.done
            .filter((r) => !r.earlier)
            .flatMap((r) =>
              r.cells.flatMap((c) => {
                const l = cellLoot(c, prices, fee);
                return l ? [{ key: `${v.c.ocid}|${r.key}|${c.cat}`, ...l, boss: r.boss, diff: r.diff, char: v.c.name, party: r.party }] : [];
              })
            )
        )
        .sort((a, b) => b.share - a.share),
    [views, prices, fee]
  );
  // Monthly bosses still to clear, one line per boss · difficulty (user 2026-12-02: a line per character was too long
  // for something once a month); each character's own weekly bosses stay as they are.
  const { monthly, weekly } = useMemo(() => {
    const groups = new Map<string, { boss: string; diff: string; rows: { v: CharView; r: Row }[]; sum: number }>();
    for (const v of views)
      for (const r of v.left) {
        if (!r.monthly) continue;
        const g = groups.get(r.key) ?? { boss: r.boss, diff: r.diff, rows: [], sum: 0 };
        g.rows.push({ v, r });
        g.sum += r.share;
        groups.set(r.key, g);
      }
    return {
      monthly: [...groups.values()],
      weekly: views.flatMap((v) => {
        const rows = v.left.filter((r) => !r.monthly);
        return rows.length ? [{ v, rows, sum: rows.reduce((a, r) => a + r.share, 0) }] : [];
      }),
    };
  }, [views]);
  const month = monthEnd(now);
  const sheetIdx = views.findIndex((v) => v.c.ocid === sheetId);
  const sheet = sheetIdx >= 0 ? views[sheetIdx] : null;
  const goSheet = (step: number) => setSheetId(views[(sheetIdx + step + views.length) % views.length].c.ocid);
  const crystal = views.reduce((a, v) => a + v.crystal, 0);
  const reward = views.reduce((a, v) => a + v.reward, 0);
  const leftSum = views.reduce((a, v) => a + v.leftSum, 0);
  const leftCount = views.reduce((a, v) => a + v.left.length, 0);
  const weeklyDone = views.reduce((a, v) => a + v.weeklyDone, 0);
  const weeklyLimit = views.reduce((a, v) => a + v.limit, 0);
  const waiting = chars.filter((c) => !(c.ocid in states)).length;
  const failed = chars.filter((c) => states[c.ocid] === null || prev[c.ocid] === null).length;
  const reset = untilReset(now);
  const setP = (ocid: string, r: Row, n: number) => setParty((prev) => withParty(prev, ocid, r.boss, r.diff, n));
  // KST like the homework page (the browser's own zone could be another), and the same word for it.
  const time = loadedAt ? kstClock(loadedAt) : "";

  return (
    <div className="flex flex-col gap-2">
      <div className={lineTile}>
        <div>
          이번 주 ·{" "}
          <b>
            목요일 0시 초기화까지 {reset.days}일 {reset.hours}시간
          </b>
        </div>
        <div className="flex items-center gap-1 text-[13px] text-muted-foreground">
          {waiting > 0 ? (
            <span className="inline-flex items-center gap-1.5" aria-live="polite">
              <Spinner /> 받는 중… {chars.length - waiting} / {chars.length}
            </span>
          ) : (
            time && `${time} 기준`
          )}
          <SoftButton type="button" aria-label="새로 고침" onClick={onRefresh} disabled={waiting > 0} className={cn("grid size-8 place-items-center rounded-[10px] text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50", focus)}>
            <RotateCw className="size-4" aria-hidden="true" />
          </SoftButton>
        </div>
      </div>
      <MissedLine failed={failed} />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-[1.4fr_1fr_1fr]">
        <div className={cn(stat, "col-span-2 lg:col-span-1")}>
          <span className={statLabel}>이번 주 보스 수익</span>
          <span className="font-num text-[30px] leading-tight text-primary-text lg:text-[34px]">{won(crystal + reward)}</span>
          <span className="text-[13px] text-muted-foreground">
            결정석 <span className="font-num">{won(crystal)}</span> · 보상 <span className="font-num">{won(reward)}</span>
          </span>
        </div>
        <div className={stat}>
          <span className={statLabel}>주간 보스</span>
          <span className="font-num text-xl lg:text-2xl">
            {weeklyDone}
            <span className="text-[0.7em] text-muted-foreground"> / {weeklyLimit}</span>
          </span>
          <span className="text-[13px] text-muted-foreground">캐릭터당 주 12마리</span>
        </div>
        <div className={stat}>
          <span className={statLabel}>남은 보스까지 잡으면</span>
          <span className="font-num text-xl lg:text-2xl">{won(crystal + reward + leftSum)}</span>
          <span className="text-[13px] text-muted-foreground">
            +{won(leftSum)} · {leftCount}마리
          </span>
        </div>
      </div>

      <Loot lines={loot} />

      <section className="tile">
        <button type="button" onClick={() => setPricesOpen(!pricesOpen)} aria-expanded={pricesOpen} className={cn("flex w-full items-center justify-between gap-3 rounded-2xl px-5 py-3.5 text-left hover:bg-muted", focus)}>
          <span className="flex flex-wrap items-baseline gap-x-2.5">
            <b className="text-[15px]">보상 가격</b>
            <span className="text-[13px] text-muted-foreground">
              수수료 {fee}% · {changed ? `${changed}개 고침` : "고치기"}
            </span>
          </span>
          <ChevronDown className={cn("size-[18px] text-muted-foreground transition-transform", pricesOpen && "rotate-180")} aria-hidden="true" />
        </button>
        <Reveal open={pricesOpen} className="px-5 pb-3">
            <div className="flex min-h-11 items-center justify-between gap-3 pb-2">
              <div className="flex items-center gap-2.5" role="group" aria-label="경매장 수수료">
                <span className="text-[13px] font-semibold">경매장 수수료</span>
                <Segmented options={AUCTION_FEE_OPTIONS} value={fee} onPick={setFee} size="h-8 px-3" text={(n) => `${n}%`} />
              </div>
              {changed > 0 && (
                <button type="button" onClick={() => setPriceText({})} className={cn("text-[13px] font-bold text-primary-text", focus)}>
                  모두 기본값으로
                </button>
              )}
            </div>
            <div className="grid gap-x-7 lg:grid-cols-2">
              {PRICE_ITEMS.map(({ id, from }) => (
                <label key={id} className="grid min-h-[54px] grid-cols-[30px_minmax(0,1fr)_100px] items-center gap-2.5 border-t border-border">
                  <ItemImg icon={ITEMS[id].icon} className="size-[30px]" />
                  <span className="flex min-w-0 flex-col">
                    <b className="truncate text-[13px]" data-tip={ITEMS[id].name}>{ITEMS[id].name}</b>
                    <span className="truncate text-[11px] text-muted-foreground" data-tip={from}>{from}</span>
                  </span>
                  <NumberField
                    value={priceText[id] ?? ""}
                    onChange={(t) => setPriceText((prev) => ({ ...prev, [id]: t }))}
                    label={`${ITEMS[id].name} 개당 가격, 억 메소`}
                    placeholder={(basePrices[id] / 10_000).toLocaleString("ko-KR", { maximumFractionDigits: 2 })}
                    suffix="억"
                    decimal
                    inputClassName={hasPrice(priceText[id]) ? "text-primary-text" : undefined}
                  />
                </label>
              ))}
            </div>
        </Reveal>
      </section>

      {leftCount > 0 && (
        <section className="tile px-4 pt-4 pb-3">
          <div className="flex flex-col gap-0.5 px-1 pb-3 lg:flex-row lg:items-baseline lg:justify-between">
            <h2 className="text-[17px] font-bold">
              이번 주 남은 보스 <span className="font-num text-[15px] text-muted-foreground">{leftCount}</span>
            </h2>
            <span className="text-[13px] text-muted-foreground">
              다 잡으면 <span className="font-num text-[15px] text-primary-text">+{won(leftSum)}</span> · 조각을 누르면 파티원 수
            </span>
          </div>
          {monthly.map((g) => (
            <div key={g.boss + g.diff} className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2.5 rounded-2xl bg-background px-3.5 py-3 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center lg:gap-3.5 lg:px-4">
              <span className="flex flex-col gap-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <b className="text-sm">{g.boss}</b>
                  <DiffChip diff={g.diff} />
                  <span className={mutedChip}>
                    월간 · {month.month}월 {month.day}일까지
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">{g.rows.length}명 남음</span>
              </span>
              <span className="col-span-2 flex flex-wrap gap-1.5 lg:col-span-1 lg:justify-end">
                {g.rows.map(({ v, r }) => (
                  <PartyPick
                    key={v.c.ocid}
                    r={r}
                    onPick={(n) => setP(v.c.ocid, r, n)}
                    className={cn("inline-flex h-7 items-center gap-1 rounded-full bg-muted px-2.5 text-xs font-semibold", hoverRing, openRing, focus)}
                    label={`${v.c.name} ${r.boss} ${r.diff} ${r.party}인, 파티원 고치기`}
                    trigger={
                      <>
                        {v.c.name}
                        {r.party > 1 && <span className="font-num text-muted-foreground">{r.party}인</span>}
                      </>
                    }
                  />
                ))}
              </span>
              <b className="col-start-2 row-start-1 font-num text-base whitespace-nowrap text-primary-text lg:col-start-3">+{won(g.sum)}</b>
            </div>
          ))}
          {weekly.map(({ v, rows, sum }, i) => (
              <div key={v.c.ocid} className={cn("grid gap-2 py-3 lg:grid-cols-[168px_minmax(0,1fr)] lg:gap-4", i > 0 && "border-t border-border")}>
                <div className="flex flex-wrap items-baseline gap-x-2 px-0.5 lg:flex-col lg:gap-0.5 lg:pt-1">
                  <b className="text-[15px]">{v.c.name}</b>
                  <span className="text-xs text-muted-foreground">{rows.length}마리 남음</span>
                  <span className="ml-auto font-num text-base text-primary-text lg:ml-0">+{won(sum)}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
                  {rows.map((r) => (
                    <PartyPick
                      key={r.key}
                      r={r}
                      onPick={(n) => setP(v.c.ocid, r, n)}
                      className={cn("flex w-full flex-col items-start gap-px rounded-xl bg-background px-3 pt-[9px] pb-2.5 text-left", hoverRing, openRing, focus)}
                      label={`${r.boss} ${r.diff} ${r.party}인, 파티원 고치기`}
                      trigger={
                        <>
                        <span className="max-w-full truncate text-[13px] font-bold" data-tip={r.boss}>{r.boss}</span>
                        <span className="flex items-center gap-[5px] text-xs text-muted-foreground">
                          <span className="inline-flex h-4 items-center rounded px-1 pt-px text-[11px] font-bold" style={DIFF_STYLE[r.diff]}>
                            {r.diff}
                          </span>
                          <b className="text-foreground">{r.party}인</b>
                        </span>
                          <span className="mt-[3px] font-num text-[15px]">{r.price ? won(r.share) : "가격 미정"}</span>
                        </>
                      }
                    />
                  ))}
                </div>
              </div>
            ))}
        </section>
      )}

      <section className="flex flex-col gap-1 tile p-2">
        <div className="flex flex-col gap-1.5 px-3 pt-2 pb-1.5 lg:flex-row lg:items-center lg:justify-between">
          <h2 className="text-[17px] font-bold">
            잡은 보스 <span className="ml-1 text-[13px] font-normal text-muted-foreground">기본값 1인</span>
          </h2>
          <label className="flex items-center justify-between gap-2.5 text-xs text-muted-foreground lg:text-[13px]">
            장신망 조각 수익
            <button type="button" role="switch" aria-checked={withMat} aria-label="장신망 조각 수익 넣기" onClick={() => setWithMat(!withMat)} className={cn("relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors after:absolute after:-inset-2", withMat ? "bg-primary" : "bg-input shadow-[inset_0_0_0_1px_var(--control)]", focus)}>
              <span className={cn("absolute top-[3px] left-[3px] size-4 rounded-full transition-transform", withMat ? "translate-x-4 bg-primary-foreground" : "bg-card ring-1 ring-control")} />
            </button>
          </label>
        </div>
        {views.map((v) => {
          const yet = v.left.filter((r) => !r.monthly).length;
          const shown = sheetOpen && sheetId === v.c.ocid;
          return (
              <button
                key={v.c.ocid}
                type="button"
                ref={(el) => {
                  if (el) rowRefs.current.set(v.c.ocid, el);
                  else rowRefs.current.delete(v.c.ocid);
                }}
                aria-haspopup="dialog"
                onPointerEnter={warmPictures}
                onFocus={warmPictures}
                onClick={() => {
                  setSheetId(v.c.ocid);
                  setSheetOpen(true);
                }}
                className={cn("grid w-full grid-cols-[36px_minmax(0,1fr)_auto_20px] items-center gap-x-2.5 gap-y-1.5 rounded-xl px-2 py-2.5 text-left hover:bg-muted lg:grid-cols-[40px_minmax(0,1fr)_278px_150px_28px] lg:gap-3.5 lg:px-3", focus, shown && "bg-muted")}
              >
                <Face src={faces[v.c.ocid]} name={v.c.name} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[15px] font-bold" data-tip={v.c.name}>{v.c.name}</span>
                  <span className="truncate text-[13px] text-muted-foreground">
                    Lv.{v.c.level} · {v.c.job} · {v.c.world}
                  </span>
                </span>
                {/* Twelve weekly cells, then the month's one at the end (user, 2026-12-06), each part with its count under it.
                    The monthly part is as wide as its count, so the count never sits under the weekly cells; its cell is
                    one weekly cell wide (MONTH_CELL). The bar got that width on top of the 210px it had (user: the
                    weekly cells stay their size), and on a phone it runs under the face too. */}
                <span className="@container col-span-4 col-start-1 row-start-2 flex items-start gap-4 text-xs whitespace-nowrap text-muted-foreground lg:col-span-1 lg:col-start-3 lg:row-start-1">
                  <span className="flex min-w-0 flex-1 flex-col gap-[5px]">
                    <span className="grid grid-cols-12 gap-[3px]" aria-hidden="true">
                      {Array.from({ length: 12 }, (_, k) => (
                        <i key={k} className={cn(BAR_CELL, k < v.weeklyDone ? BAR_DONE : k < v.weeklyDone + yet ? BAR_YET : BAR_EMPTY)} />
                      ))}
                    </span>
                    <span>
                      주간 <span className="font-num">{v.weeklyDone} / {v.limit}</span>
                    </span>
                  </span>
                  <span className={cn("flex shrink-0 flex-col items-end gap-[5px]", MONTH_PART)}>
                    <i aria-hidden="true" className={cn(BAR_CELL, MONTH_CELL, v.monthly === "done" ? BAR_DONE : v.monthly === "yet" ? BAR_YET : BAR_EMPTY)} />
                    <span>
                      월간 <span className="font-num">{monthlyDone(v)} / 1</span>
                    </span>
                  </span>
                </span>
                <span className="text-right font-num text-base lg:text-lg">{v.state === undefined ? <Spinner /> : <Digits>{won(v.crystal + v.reward)}</Digits>}</span>
                <ChevronRight className="size-[18px] text-muted-foreground" aria-hidden="true" />
              </button>
          );
        })}
      </section>

      <Sheet open={sheetOpen && sheetIdx >= 0} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          showCloseButton={false}
          // Back to the row of the character on show, which prev / next may have changed.
          finalFocus={() => (sheetId && rowRefs.current.get(sheetId)) || true}
          className={sheetPanel}
        >
          {sheet && (
            <>
              <SheetHead face={faces[sheet.c.ocid]} name={sheet.c.name} index={sheetIdx} count={views.length} onStep={goSheet}>
                Lv.{sheet.c.level} · {sheet.c.job} · 주간 보스 <span className="font-num">{sheet.weeklyDone} / {sheet.limit}</span> · 월간{" "}
                <span className="font-num">{monthlyDone(sheet)} / 1</span>
              </SheetHead>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-4 pt-4 pb-2 lg:px-5">
                <span className="font-num text-[26px] leading-tight text-primary-text">{won(sheet.crystal + sheet.reward)}</span>
                <span className="text-[13px] text-muted-foreground">
                  결정석 <span className="font-num">{won(sheet.crystal)}</span> · 보상 <span className="font-num">{won(sheet.reward)}</span>
                </span>
              </div>
              <div className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4 lg:px-3">
                <h3 className={sheetSection}>
                  <span>
                    잡은 보스 <span className="font-num text-primary-text">{sheet.done.length}</span>
                  </span>
                </h3>
                <div className={cn("grid min-h-11 grid-cols-6 items-center gap-1 px-2.5 text-xs font-semibold text-muted-foreground", doneCols)}>
                  <span className="hidden @2xl:block">보스</span>
                  <span className="hidden @2xl:block">파티원</span>
                  {CATEGORIES.map((k) => (
                    <span key={k.cat} className="flex flex-col items-center gap-[3px] text-center text-[10px] leading-tight">
                      <ItemImg icon={k.icon} className="size-6" />
                      {k.label}
                    </span>
                  ))}
                  <span className="hidden text-right @2xl:block">결정석 · 보상</span>
                </div>
                {sheet.done.map((r, i) => (
                  <DoneRow
                    key={r.key}
                    r={r}
                    zebra={i % 2 === 1}
                    withMat={withMat}
                    prices={prices}
                    onParty={(n) => setP(sheet.c.ocid, r, n)}
                    fee={fee}
                    markOf={(cat) => markKey(sheet.c.ocid, r.key, cat)}
                    onMarks={setMarks}
                  />
                ))}
                {!sheet.done.length && <p className="px-3 py-2.5 text-[13px] text-muted-foreground">{sheet.state === null ? "스케줄러를 못 받음 → 새로 고침" : "아직 잡은 보스 없음"}</p>}
                {sheet.left.length > 0 && (
                  <>
                    <h3 className={cn(sheetSection, "mt-3 border-t border-border pt-4")}>
                      <span>
                        안 잡은 보스 <span className="font-num text-muted-foreground">{sheet.left.length}</span>
                      </span>
                      <span className="font-num text-[13px] font-semibold text-muted-foreground">잡으면 +{won(sheet.leftSum)}</span>
                    </h3>
                    {sheet.left.map((r, i) => (
                      <LeftRow key={r.key} r={r} zebra={i % 2 === 1} onParty={(n) => setP(sheet.c.ocid, r, n)} />
                    ))}
                  </>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

const stat = "flex flex-col gap-1.5 tile px-4 py-[18px] lg:px-5";
const statLabel = "text-[13px] font-semibold text-muted-foreground";
/** A cell of a character's boss bar: cleared, on the scheduler still to do, or not on it. */
const BAR_CELL = "h-2 rounded-[3px]";
/** The monthly part of a character's bar: as wide as "월간 1 / 1". */
const MONTH_PART = "w-[52px]";
/**
 * Its cell, one weekly cell wide: the weekly grid is the bar (100cqw) less the 16px gap, the 52px part and the eleven
 * 3px gaps between twelve cells.
 */
const MONTH_CELL = "w-[calc((100cqw-101px)/12)]";
/** The month's one monthly boss, as a count. */
const monthlyDone = (v: { monthly: "done" | "yet" | "none" }) => (v.monthly === "done" ? 1 : 0);
const BAR_DONE = "bg-primary";
const BAR_YET = "shadow-[inset_0_0_0_1.5px_var(--primary)]";
const BAR_EMPTY = "bg-muted";
/**
 * The sheet's table from 672px of room (wide enough for the boss name): crystal and drops share one money column so it
 * fits the 720px sheet. Below that each boss takes two lines.
 */
const doneCols = "@2xl:min-h-[52px] @2xl:grid-cols-[minmax(0,1fr)_64px_repeat(6,40px)_112px] @2xl:gap-1.5 @2xl:px-3";
/** "잡은 보스 n" · "안 잡은 보스 n" over their rows in the sheet. */
const sheetSection = "flex items-baseline justify-between gap-2 px-2.5 pt-1 pb-1.5 text-sm font-bold @2xl:px-3";
const doneRow = (zebra: boolean) => cn("grid grid-cols-6 items-center gap-x-1 gap-y-2 rounded-[10px] px-2.5 py-3 @2xl:py-1.5", doneCols, zebra && "bg-background");

type MarkSet = Record<string, string | true | number | undefined>;

function DoneRow({ r, zebra, withMat, prices, fee, onParty, markOf, onMarks }: { r: Row; zebra: boolean; withMat: boolean; prices: Prices; fee: number; onParty: (n: number) => void; markOf: (cat: Cell["cat"]) => string; onMarks: (set: MarkSet) => void }) {
  if (r.earlier)
    return (
      <div className={doneRow(zebra)}>
        {/* No party or drop cells here, so the name may take their room; chips wrap before the name is cut. */}
        <span className="col-span-4 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 @2xl:col-span-8">
          <span className="truncate font-semibold" data-tip={r.boss}>{r.boss}</span>
          <DiffChip diff={r.diff} />
          <span className={mutedChip}>이번 달 잡음</span>
        </span>
        <span className="col-span-2 text-right text-xs text-muted-foreground @2xl:col-span-1 @2xl:col-start-9 @2xl:text-[13px]">지난 주 수익</span>
      </div>
    );
  const mat = MATERIALS[r.key];
  const hasCells = r.cells.some((c) => c.kind !== "none");
  return (
    <div className={doneRow(zebra)}>
      <span className="col-span-4 flex min-w-0 flex-col items-start gap-0.5 @2xl:col-span-1">
        <BossLine r={r} />
        {mat && (
          <span className={cn("text-xs", withMat ? "text-foreground" : "text-muted-foreground")}>
            {mat.name} {mat.count}개{withMat ? ` · +${won(r.material)}` : ""}
          </span>
        )}
        <span className="text-xs text-muted-foreground @2xl:hidden">
          결정석 <span className="font-num whitespace-nowrap text-foreground">{r.price ? won(r.share) : "가격 미정"}</span>
          {r.reward > 0 && (
            <span className="whitespace-nowrap">
              {" "}
              · 보상 <span className="font-num text-primary-text">+{won(r.reward)}</span>
            </span>
          )}
        </span>
      </span>
      <PartyCell r={r} onParty={onParty} />
      {r.cells.map((c) => (
        <span key={c.cat} className={cn("grid place-items-center", !hasCells && "@max-2xl:hidden")}>
          <CellButton cell={c} boss={r.boss} prices={prices} party={r.party} fee={fee} mark={markOf(c.cat)} onMarks={onMarks} />
        </span>
      ))}
      <span className="hidden flex-col items-end font-num whitespace-nowrap @2xl:flex">
        <span>{r.price ? <Digits>{won(r.share)}</Digits> : "가격 미정"}</span>
        {r.reward > 0 && <span className="text-xs text-primary-text"><Digits>{`+${won(r.reward)}`}</Digits></span>}
      </span>
    </div>
  );
}

/** A boss's name with its difficulty (and 월간) on a row of the sheet, cleared or still to clear. */
function BossLine({ r }: { r: Row }) {
  return (
    <span className="flex max-w-full items-center gap-2">
      <span className="truncate font-semibold" data-tip={r.boss}>{r.boss}</span>
      <DiffChip diff={r.diff} />
      {r.monthly && <span className={mutedChip}>월간</span>}
    </span>
  );
}

/** The party size of a row, set from the sheet (cleared bosses and those still to clear). */
function PartyCell({ r, onParty }: { r: Row; onParty: (n: number) => void }) {
  return (
    <span className="col-span-2 self-start justify-self-end @2xl:col-span-1 @2xl:self-center @2xl:justify-self-start">
      <PartyPick
        r={r}
        onPick={onParty}
        className={cn("inline-flex h-[30px] items-center gap-1 rounded-[9px] bg-muted px-2.5 text-[13px] font-bold", hoverRing, openRing, focus)}
        label={`${r.boss} 파티원 ${r.party}명, 고치기`}
        trigger={
          <>
            <span className="font-num">{r.party}</span>인
            <Pencil className="size-[13px] text-muted-foreground" aria-hidden="true" />
          </>
        }
      />
    </span>
  );
}

/**
 * A boss still to clear this week, in the sheet under the cleared ones (user 2026-12-05, mock-up A: "남은 보스도 한번에
 * 설정"): its party set here as well, and the crystal it will bring. The reward cells open once it is cleared.
 */
function LeftRow({ r, zebra, onParty }: { r: Row; zebra: boolean; onParty: (n: number) => void }) {
  const crystal = r.price ? won(r.share) : "가격 미정";
  return (
    <div className={doneRow(zebra)}>
      <span className="col-span-4 flex min-w-0 flex-col items-start gap-0.5 @2xl:col-span-1">
        <BossLine r={r} />
        <span className="text-xs text-muted-foreground @2xl:hidden">
          잡으면 결정석 <span className="font-num whitespace-nowrap text-foreground">{crystal}</span>
        </span>
      </span>
      <PartyCell r={r} onParty={onParty} />
      <span className="hidden text-center text-xs text-muted-foreground @2xl:col-span-6 @2xl:block">잡으면 보상 칸이 열림</span>
      <span className="hidden text-right font-num whitespace-nowrap text-muted-foreground @2xl:block">{r.price ? <Digits>{crystal}</Digits> : crystal}</span>
    </div>
  );
}

const cellBase = cn("relative grid size-10 place-items-center rounded-xl bg-muted", hoverRing, focus);

/** An item as a line: its picture, name and price (a box's choices, a taken item's head). */
function ItemLine({ id, prices }: { id: ItemId; prices: Prices }) {
  return (
    <>
      <ItemImg icon={ITEMS[id].icon} className="size-7" />
      <span className="truncate">{ITEMS[id].name}</span>
      <span className="font-num text-xs text-muted-foreground">{won(priceOf(id, prices))}</span>
    </>
  );
}
const itemLine = "grid min-h-10 grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-2 rounded-[9px] px-2 text-left text-[13px] font-semibold";

/**
 * One reward cell (user 2026-12-02). A single item: pressing it means it was taken — checked at once, and with a party
 * a popover asks who shared it; pressing it again takes the check back. A box: pressing it asks what came out (then
 * who shared it); pressing it again once something came out takes that back. Outside or Esc only closes the popover.
 */
function CellButton({ cell, boss, prices, party, fee, mark, onMarks }: { cell: Cell; boss: string; prices: Prices; party: number; fee: number; mark: string; onMarks: (set: MarkSet) => void }) {
  const [open, setOpen] = useState(false);
  if (cell.kind === "none")
    return (
      <span className="text-base text-border" aria-hidden="true">
        ·
      </span>
    );
  const k = splitKeys(mark);
  const taken = takenId(cell) !== null;
  const tag = taken ? splitTag(cell.split, party) : null;
  const shared = party > 1;
  const box = cell.kind === "box" ? BOXES[cell.id] : null;
  const got = cell.kind === "box" && cell.got ? item(cell.got) : null;
  const name = box ? box.name : ITEMS[cell.id as ItemId].name;
  const onSplit = (ch: SplitChange) =>
    onMarks({ ...(ch.n !== undefined && { [k.n]: ch.n ?? undefined }), ...(ch.cut !== undefined && { [k.cut]: ch.cut ?? undefined }) });
  const press = () => {
    if (taken) {
      onMarks({ [mark]: undefined, [k.n]: undefined, [k.cut]: undefined });
      return setOpen(false);
    }
    if (box) return setOpen(true);
    onMarks({ [mark]: true });
    setOpen(shared);
  };
  return (
    <Popover open={open} onOpenChange={(next, details) => (details.reason === "trigger-press" ? press() : setOpen(next))}>
      <PopoverTrigger
        className={cn(cellBase, taken && pickedRing, openRing)}
        aria-label={`${boss} ${name}, ${taken ? `${got ? `${got.name} 나옴` : "먹음"}${tag ? ` · ${tag}` : ""} — 누르면 취소` : box ? "나온 것 고르기" : "먹음"}`}
      >
        <ItemImg icon={(box ?? ITEMS[cell.id as ItemId]).icon} className={cn("size-[30px] lg:size-8", !taken && "opacity-50 saturate-50")} />
        {got && (
          <span className="absolute -right-1.5 -bottom-1.5 grid size-6 place-items-center rounded-lg bg-card shadow-[0_0_0_1.5px_var(--primary)]">
            <ItemImg icon={got.icon} className="size-5" />
            {got.level && <span className="absolute -top-1.5 -right-1 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-[3px] pt-px font-num text-[9px] text-primary-foreground">{got.level}</span>}
          </span>
        )}
        {box && !got && <span aria-hidden="true" className="absolute right-[3px] bottom-px border-x-[3px] border-t-4 border-x-transparent border-t-muted-foreground" />}
        {tag && <span className="absolute -top-1.5 -left-1.5 grid h-4 place-items-center rounded-full bg-primary px-1 pt-px font-num text-[9px] font-bold whitespace-nowrap text-primary-foreground">{tag}</span>}
      </PopoverTrigger>
      {/* Five or six to share among: narrower number buttons and a wider popover, so the row still fits (Codex review). */}
      <PopoverContent align="start" aria-label={name} className={cn("gap-1.5 p-1.5", shared && party > 4 ? "w-[328px]" : "w-[288px]")}>
        {box ? (
          <>
            <span className="px-2 pt-1.5 pb-0.5 text-xs text-muted-foreground">{box.name} · 나온 것</span>
            {box.opts.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={cell.kind === "box" && cell.got === id}
                onClick={() => (onMarks({ [mark]: id }), shared || setOpen(false))}
                className={cn(itemLine, "hover:bg-muted", focus, cell.kind === "box" && cell.got === id && "bg-primary/14 shadow-[inset_0_0_0_1.5px_var(--primary)]")}
              >
                <ItemLine id={id} prices={prices} />
              </button>
            ))}
          </>
        ) : (
          <div className={itemLine}>
            <ItemLine id={cell.id as ItemId} prices={prices} />
          </div>
        )}
        {taken && shared && <SplitRows party={party} split={cell.split} gross={cellPrice(cell, prices)} fee={fee} onSplit={onSplit} />}
      </PopoverContent>
    </Popover>
  );
}
