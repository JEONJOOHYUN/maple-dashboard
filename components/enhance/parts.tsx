"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Package, type LucideIcon } from "lucide-react";
import { eok } from "@/components/ev/ui";
import { CharacterFilter, ItemFilter, NO_ITEM_FILTER, PICK_W, ROW_PAGE, itemMatches, liveFilter, newestPage, useItemNames } from "@/components/enhance/board-bits";
import { Pager, usePage } from "@/components/pager";
import { EmptyLine } from "@/components/ui/empty-line";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Digits } from "@/components/ui/digits";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BELOW, MENU_ARROW, NONE } from "@/components/ui/menu-select";
import { eventGroups, roundDates, roundName, roundsPerCard, splitGroup, type EventGroup, type EventRound } from "@/lib/enhance/events";
import type { ItemInfo } from "@/lib/enhance/items";
import type { SkipReason } from "@/lib/enhance/judge";
import type { SfRow } from "@/lib/enhance/parse";
import { topText } from "@/lib/ev/luck";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/** "+9억 8,000만" / "−1.1억" / "0". */
export const signed = (meso: number) => (meso > 0 ? "+" : meso < 0 ? "−" : "") + eok(Math.abs(meso));
/** For calendar cells: "+106억" · "+4.3억" · "−199만". */
export function signedShort(meso: number): string {
  const abs = Math.abs(meso);
  const sign = meso > 0 ? "+" : meso < 0 ? "−" : "";
  if (abs >= 1e12) return sign + eok(abs);
  if (abs >= 99.95e8) return `${sign}${formatNumber(abs / 1e8)}억`;
  if (abs >= 0.995e8) return `${sign}${(abs / 1e8).toFixed(1)}억`;
  if (abs >= 1e4) return `${sign}${Math.round(abs / 1e4)}만`;
  return sign + formatNumber(abs);
}
export const tone = (v: number) => (v > 0 ? "text-gain" : v < 0 ? "text-loss" : "text-muted-foreground");

export const SKIP_LABEL: Record<SkipReason, string> = {
  old: "개편 전",
  superior: "슈페리얼",
  item: "강화 아이템",
  level: "레벨 모름",
  range: "레벨 확인 필요",
};

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("min-w-0 tile", className)}>{children}</section>;
}

/** The title line of a 한눈에 card on both boards, with its icon in our orange (four cards had their own copy). */
export function CardTitle({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 px-4 pt-3.5 pb-1 text-sm font-bold">
      <Icon className="size-4 text-primary-text" aria-hidden="true" />
      {children}
    </h2>
  );
}

/**
 * An item's picture, its name and the line under it (the character, or a ranking's own line): the 내역 rows of both
 * boards and the ranking rows had a copy each. `cutSub` keeps that line on one line, with the whole of it as its tooltip.
 */
export function ItemCell({ info, name, sub, cutSub = true }: { info: ItemInfo; name: string; sub: string; cutSub?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <ItemIcon info={info} />
      <span className="flex min-w-0 flex-col gap-0.5">
        <b className="truncate text-sm" data-tip={name}>
          {name}
        </b>
        <span className={cutSub ? "truncate text-xs text-muted-foreground" : "text-xs text-muted-foreground"} data-tip={cutSub ? sub : undefined}>
          {sub}
        </span>
      </span>
    </span>
  );
}

/** The first column's width from sm up, by board: a potential roll's grade, a star force try's "21 → 22". Whole strings, for Tailwind to find. */
const LEAD_W = {
  88: "sm:grid-cols-[88px_minmax(0,1fr)_auto]",
  100: "sm:grid-cols-[100px_minmax(0,1fr)_auto]",
};

/**
 * The frame of one record (a roll, a try) in a 내역 list and in an item window, on both boards: three columns, and a
 * 3px bar down the left in the colour of how it went (`bar`).
 */
export function RecordRow({ bar, lead, children }: { bar: string; lead: keyof typeof LEAD_W; children: ReactNode }) {
  return (
    <div
      className={cn("grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-2.5 border-b border-border px-4 py-2.5 last:border-b-0 sm:gap-3", LEAD_W[lead])}
      style={{ boxShadow: `inset 3px 0 0 ${bar}` }}
    >
      {children}
    </div>
  );
}

/**
 * A board's 내역 list (재설정 내역 · 강화 내역), which both boards had a copy of: the title and its count, the character
 * and item fields, the board's own field and switch, then the records newest first, a page at a time. The board says
 * which records it keeps (`keep`, the same between renders: a new one filters the whole period again) and what that
 * hangs on (`keepKey`, so the list starts again at its first page when it changes).
 */
export function HistoryList<E extends { row: { who: string; item: string } }>({
  title,
  entries,
  characters,
  keep,
  keepKey,
  field,
  check,
  row,
}: {
  title: string;
  entries: E[];
  characters: string[];
  keep: (e: E) => boolean;
  keepKey: string;
  /** The board's own field after the item's (종류 · 결과). */
  field: ReactNode;
  /** The switch at the end of the fields. */
  check: { label: string; checked: boolean; onChange: (checked: boolean) => void };
  /** One record's row, with its `key`. */
  row: (e: E) => ReactNode;
}) {
  const [who, setWho] = useState("");
  const [picked, setItem] = useState(NO_ITEM_FILTER);
  // Items of the chosen character (every item when no character is chosen). Both lists go over every record of the
  // period: kept between renders, so turning a page does not filter them all again.
  const items = useItemNames(entries, who);
  const item = liveFilter(picked, items);
  const { picked: itemPicked, query: itemQuery } = item;
  const list = useMemo(() => {
    const by = { picked: itemPicked, query: itemQuery };
    return entries.filter((e) => (!who || e.row.who === who) && itemMatches(e.row.item, by) && keep(e));
  }, [entries, who, itemPicked, itemQuery, keep]);
  // Newest first, a page at a time (user, 2026-11-13: pages rather than a list that grows with "더 보기").
  const pager = usePage(`${who}|${item.picked}|${item.query}|${keepKey}`, list.length, ROW_PAGE);
  const top = useRef<HTMLDivElement>(null);
  const shown = newestPage(list, pager);
  return (
    <Card className="overflow-hidden">
      {/* The count has a line of its own, as in 모아보기: next to the fields, a change of its digits moved the field
          that had just been used. */}
      <div ref={top} className="flex scroll-mt-4 flex-col gap-2.5 border-b border-border px-4 py-3">
        <b className="text-sm">
          {title} <span className="font-medium text-muted-foreground">{list.length.toLocaleString("ko-KR")}건</span>
        </b>
        <div className="flex flex-wrap items-center gap-2.5">
          <CharacterFilter names={characters} value={who} onChange={(name) => (setWho(name), setItem(NO_ITEM_FILTER))} className={PICK_W.who} />
          <ItemFilter names={items} value={item} onChange={setItem} className={PICK_W.item} />
          {field}
          <label className="relative inline-flex items-center gap-1.5 text-[13px] after:absolute after:-inset-2">
            <input type="checkbox" checked={check.checked} onChange={(e) => check.onChange(e.target.checked)} className="size-4 accent-primary" />
            {check.label}
          </label>
        </div>
      </div>
      {shown.length === 0 && <EmptyLine className="px-4 py-8">해당 기록 없음</EmptyLine>}
      {shown.map(row)}
      <Pager page={pager.page} pages={pager.pages} onPage={pager.go} anchor={top} className="border-t border-border py-3" />
    </Card>
  );
}

/** How many rows a ranking card shows; the rest are in its window. */
const RANK_TOP = 3;

/**
 * A ranking card's title, with "더 보기" on the right when the list is longer than the card shows (user, 2026-11-14).
 * In the title row so the button sits at the same height on every card of a row, whatever their lengths.
 */
function RankHead({ title, more, onMore }: { title: string; more: boolean; onMore: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2">
      <h2 className="text-sm font-bold">{title}</h2>
      {more && (
        <button type="button" onClick={onMore} className="relative rounded-sm text-xs font-semibold text-primary-text outline-none after:absolute after:-inset-2 hover:underline focus-visible:ring-3 focus-visible:ring-focus">
          더 보기
        </button>
      )}
    </div>
  );
}

/** The whole ranking a card shows the top of, in a window like an item's; a row opens that item (user, 2026-11-14). */
function RankDialog({ title, count, open, onClose, children }: { title: string; count: number; open: boolean; onClose: () => void; children: ReactNode }) {
  // Focus goes to the list, not to its first row.
  const listRef = useRef<HTMLDivElement>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent initialFocus={listRef} className="flex max-h-[86dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg" data-clarity-mask="true">
        <div className="flex flex-col gap-1 border-b border-border p-4 pr-12">
          <DialogTitle className="text-base leading-tight font-bold">{title}</DialogTitle>
          <DialogDescription className="text-xs">{count.toLocaleString("ko-KR")}개 · 누르면 그 아이템의 내역</DialogDescription>
        </div>
        <div ref={listRef} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none [&>*:first-child]:border-t-0">
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One ranking, best first: the card shows the top three, "더 보기" opens the whole list in a window (user, 2026-11-14).
 * Generic over what a row is; the caller says how to read one.
 */
export function RankCard<T>({
  title,
  empty,
  rows,
  rowKey,
  name,
  sub,
  cutSub = false,
  value,
  share,
  color,
  info,
  onOpen,
}: {
  title: string;
  empty: string;
  /** The whole ranking, best first. */
  rows: T[];
  rowKey: (row: T) => string;
  name: (row: T) => string;
  /** The line under the name. */
  sub: (row: T) => string;
  /** Keeps that line on one line, with the whole of it as its tooltip. */
  cutSub?: boolean;
  /** The text on the right, in `color`. */
  value: (row: T) => string;
  /** 상위 % under that text (rankings by profit). */
  share?: (row: T) => number | null;
  color?: string;
  info: (row: T) => ItemInfo;
  onOpen: (key: string) => void;
}) {
  const [all, setAll] = useState(false);
  // The window's list runs past 9: room for two digits there.
  const line = (row: T, i: number, wide = false) => {
    const key = rowKey(row);
    return (
      <button
        key={key}
        type="button"
        onClick={() => (setAll(false), onOpen(key))}
        className={cn(
          // The ring is drawn inside: the card and the window's list would cut one drawn outside.
          "press-static grid w-full items-center gap-2.5 border-t border-border px-4 py-2.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-focus focus-visible:ring-inset",
          wide ? "grid-cols-[30px_minmax(0,1fr)_auto]" : "grid-cols-[18px_minmax(0,1fr)_auto]"
        )}
      >
        <b className="font-num text-[15px] text-muted-foreground">
          <Digits>{i + 1}</Digits>
        </b>
        <ItemCell info={info(row)} name={name(row)} sub={sub(row)} cutSub={cutSub} />
        <span className="flex flex-col items-end">
          <b className={cn("font-num text-sm whitespace-nowrap", color)}><Digits>{value(row)}</Digits></b>
          {share && <TopShare q={share(row)} />}
        </span>
      </button>
    );
  };
  return (
    <Card className="overflow-hidden">
      <RankHead title={title} more={rows.length > RANK_TOP} onMore={() => setAll(true)} />
      {rows.length === 0 && <EmptyLine className="border-t border-border px-4">{empty}</EmptyLine>}
      {rows.slice(0, RANK_TOP).map((row, i) => line(row, i))}
      <RankDialog title={title} count={rows.length} open={all} onClose={() => setAll(false)}>
        {rows.map((row, i) => line(row, i, true))}
      </RankDialog>
    </Card>
  );
}

/** Records an item window lists at a time; "더 보기" adds as many again. */
const WINDOW_PAGE = 100;

/**
 * What an item window (a 모아보기 card or a ranking row opened) shows: the item, its records and how many of them.
 * The window stays mounted between items (a `key` unmounted it in one frame, before its exit could play), so while it
 * closes it goes on showing the last item it had. Every opening starts from the first page again, and so does
 * another item. Closed, it keeps the records it last had: the board's updates (every few hundred ms while records
 * arrive) do not filter the whole period again for a window nobody sees. `keyOf` must keep its identity.
 */
export function useItemWindow<I extends { key: string }, E>(live: I | null, entries: E[], keyOf: (e: E) => string) {
  const [limit, setLimit] = useState(WINDOW_PAGE);
  const [kept, setKept] = useState(live);
  if (live && live !== kept) setKept(live);
  const item = live ?? kept;
  const liveKey = live?.key ?? "";
  const [openKey, setOpenKey] = useState(liveKey);
  if (liveKey !== openKey) {
    setOpenKey(liveKey);
    if (liveKey) setLimit(WINDOW_PAGE);
  }
  const [source, setSource] = useState(entries);
  if (live && source !== entries) setSource(entries);
  const key = item?.key;
  const list = useMemo(() => (key === undefined ? [] : source.filter((e) => keyOf(e) === key)), [source, key, keyOf]);
  return { item, list, shown: list.slice(-limit).reverse(), left: list.length - limit, more: () => setLimit(limit + WINDOW_PAGE) };
}

/** One of the numbers at the top of an item window. */
type WindowTile = { label: string; node: ReactNode };

/**
 * The window both boards open for one item (useItemWindow): its picture, name and a line about it, its numbers
 * (`tiles`, left out when there are none to show) and anything the board adds under them (`extra`), then its records
 * newest first with "더 보기". `head` = null while nothing was opened yet.
 */
export function ItemWindow({
  open,
  onClose,
  head,
  rows,
  left,
  onMore,
}: {
  open: boolean;
  onClose: () => void;
  head: { info: ItemInfo; title: string; description: ReactNode; tiles?: WindowTile[]; extra?: ReactNode } | null;
  rows: ReactNode;
  left: number;
  onMore: () => void;
}) {
  // Focus goes to the list itself when the window opens. Left to the default it lands on the first button inside,
  // which is "더 보기" at the very bottom of a long list, and the list opens scrolled down to it.
  const listRef = useRef<HTMLDivElement>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent initialFocus={listRef} className="flex max-h-[86dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl" data-clarity-mask="true">
        {head && (
          <>
            <div className="flex flex-col gap-3 border-b border-border p-4">
              {/* Room on the right for the close button. */}
              <div className="flex items-center gap-3 pr-9">
                <ItemIcon info={head.info} size={44} />
                <div className="flex min-w-0 flex-col gap-1">
                  {/* Not cut: this is where a name that is cut in the lists can be read whole. */}
                  <DialogTitle className="text-base leading-tight font-bold">{head.title}</DialogTitle>
                  <DialogDescription className="text-xs">{head.description}</DialogDescription>
                </div>
              </div>
              {head.tiles && (
                <div className="grid grid-cols-3 divide-x divide-border rounded-lg bg-muted py-2.5">
                  {head.tiles.map((t) => (
                    <div key={t.label} className="flex min-w-0 flex-col items-center gap-1 px-2">
                      <span className="text-xs text-muted-foreground">{t.label}</span>
                      {t.node}
                    </div>
                  ))}
                </div>
              )}
              {head.extra}
            </div>
            <div ref={listRef} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none">
              {rows}
              {left > 0 && (
                <button type="button" onClick={onMore} className="press-static w-full border-t border-border py-3 text-[13px] font-semibold text-primary-text outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-focus focus-visible:ring-inset">
                  더 보기 ({left.toLocaleString("ko-KR")}건 남음)
                </button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** `share` adds the item's 상위 % beside the profit, small (user, 2026-12-06). */
export function Delta({ v, share, className }: { v: number; share?: number | null; className?: string }) {
  const value = (
    <b className={cn("font-num whitespace-nowrap", tone(v), className)}>
      <Digits>{signed(v)}</Digits>
    </b>
  );
  if (share == null) return value;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
      {value}
      <TopShare q={share} />
    </span>
  );
}

/** "상위 8.4%": the share of people who would have done as well or better (lib/ev/luck.ts). */
export function TopShare({ q, className }: { q: number | null; className?: string }) {
  if (q === null) return null;
  return <span className={cn("font-num text-[11px] font-semibold whitespace-nowrap text-muted-foreground", className)}>{topText(q)}</span>;
}

/** 행운 · 저주 on both boards: one item, its profit and a line on it. `onOpen` = pressing it opens the item. */
export type DuoItem = { label: string; title: string; value: number | null; share?: number | null; sub: string; onOpen?: () => void };
export function DuoBox({ label, title, value, share, sub, onOpen, className }: DuoItem & { className: string }) {
  const body = (
    <>
      <span className="text-[11px] text-muted-foreground">{label}</span>
      {/* One line: a name on two lines made this box taller than the one next to it. */}
      <b className="truncate text-sm leading-snug" data-tip={title}>
        {title}
      </b>
      {value === null ? <b className="font-num text-lg text-muted-foreground">—</b> : <Delta v={value} share={share} className="text-lg" />}
      <span className="text-[11px] text-muted-foreground">{sub}</span>
    </>
  );
  const css = cn("flex min-w-0 flex-col gap-0.5 rounded-lg px-3 py-2.5", className);
  if (!onOpen) return <div className={css}>{body}</div>;
  return (
    <button type="button" onClick={onOpen} className={cn(css, "text-left outline-none transition-[filter,scale] hover:brightness-95 focus-visible:ring-3 focus-visible:ring-focus dark:hover:brightness-125")}>
      {body}
    </button>
  );
}

/**
 * One line over the 모아보기 cards when a single item is picked (user, 2026-11-13): what the cards of that item add up
 * to. `delta` = null when none of them has a profit to add.
 */
export function PickedTotal({ spent, delta }: { spent: number; delta: number | null }) {
  return (
    <Card className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-[13px]">
      <b>이 아이템 합계</b>
      <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span>
          <span className="text-muted-foreground">사용 메소</span> <b className="font-num whitespace-nowrap">{eok(spent)}</b>
        </span>
        <span>
          <span className="text-muted-foreground">손익</span> {delta === null ? <b className="text-muted-foreground">제외</b> : <Delta v={delta} />}
        </span>
      </span>
    </Card>
  );
}

/**
 * Small label on a card or a try (a count, a streak, an event). A plain one adds `tile-edge`, a coloured one its own
 * border colour: `tile-edge` makes the border transparent, so the two never go on one label.
 */
export const CHIP = "rounded border px-1.5 text-[11px] leading-[calc(18/11)] font-semibold whitespace-nowrap";

/** One small box of a card: a label and a number on one line (the number drops under the label when it does not fit). */
export function Tile({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-wrap items-baseline justify-center gap-x-1.5 rounded-md bg-muted px-1 py-[7px]", className)}>
      <span className="text-[11px] text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

/** What was used against the average: the bar is what was used, the tick is the average. Past the tick = worse than average. */
export function Gauge({ label, title, used, mean, children }: { label: ReactNode; /** The label in words, when it is not a plain string. */ title?: string; used: number; mean: number; children: ReactNode }) {
  const scale = Math.max(used, mean) * 1.15 || 1;
  const pct = (v: number) => `${Math.min(100, Math.max(0, (v / scale) * 100))}%`;
  return (
    <div className="flex flex-col gap-[5px]">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="min-w-0 truncate text-muted-foreground" data-tip={title ?? (typeof label === "string" ? label : undefined)}>
          {label}
        </span>
        <span className="whitespace-nowrap">{children}</span>
      </div>
      <div className="relative h-2 rounded-full bg-muted" aria-hidden="true">
        <span className={cn("block h-2 min-w-1 rounded-full", used > mean ? "bg-loss" : "bg-gain")} style={{ width: pct(used) }} />
        <span className="absolute -top-[3px] h-3.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground" style={{ left: pct(mean) }} />
      </div>
    </div>
  );
}

/** Item picture straight from NEXON's icon host, or a box when the item is not in the account's equipment. */
export function ItemIcon({ info, size = 36 }: { info: ItemInfo; size?: number }) {
  return (
    <span
      className={cn("flex shrink-0 items-center justify-center rounded-lg", info.icon ? "bg-muted" : "border border-dashed border-border text-muted-foreground")}
      style={{ width: size, height: size }}
    >
      {info.icon ? (
        // eslint-disable-next-line @next/next/no-img-element -- NEXON icon host, shown as is (never stored or resized by us)
        <img src={info.icon} alt="" loading="lazy" className="max-h-[78%] max-w-[78%] object-contain" />
      ) : (
        <Package className="size-4" aria-hidden="true" />
      )}
    </span>
  );
}


/** What a set of records added up to, for a date row and the strip: `delta` = null when none had a profit to count. */
export type EventTally = { count: number; spent: number; delta: number | null };

/**
 * What the 모아보기 event fields hold (A안, user 2026-11-16), on both boards: the events of the records, the event and
 * round picked, and once one is picked its records counted the way the cards count them — `build` over all of them
 * and over each round's, what each adds up to (`tally`), and how many rounds each card (`key`) was in. `picked` =
 * what the cards show for the pick (null = no event picked). Every function passed must keep its identity.
 */
export function useEventPick<E, S>(entries: E[], at: (e: E) => number, kind: (e: E) => string, build: (list: E[]) => S, tally: (s: S) => EventTally, key: (e: E) => string) {
  const groups = useMemo(() => eventGroups(entries, at, kind), [entries, at, kind]);
  const [pick, setPick] = useState({ group: "", round: "" });
  const group = groups.find((g) => g.label === pick.group);
  const round = group?.rounds.find((r) => r.id === pick.round);
  const ev = useMemo(() => {
    const g = groups.find((x) => x.label === pick.group);
    if (!g) return null;
    const split = splitGroup(entries, g, at, kind);
    const all = build(split.all);
    const rounds = split.rounds.map((list) => build(list));
    return { all, rounds, tallies: [all, ...rounds].map(tally), cards: roundsPerCard(split.rounds, key) };
  }, [groups, pick.group, entries, at, kind, build, tally, key]);
  // Where the pick sits in the event's lists: 0 = the whole event, then its rounds.
  const place = ev && group ? (round ? group.rounds.indexOf(round) + 1 : 0) : -1;
  return {
    groups,
    pick,
    onPick: (label: string, roundId: string) => setPick({ group: label, round: roundId }),
    group,
    round,
    /** Handed to an item window so it counts the same records as the card. */
    scope: group ? { group, round } : undefined,
    ev,
    picked: ev && place >= 0 ? (place === 0 ? ev.all : ev.rounds[place - 1]) : null,
    tally: ev && place >= 0 ? ev.tallies[place] : undefined,
  };
}

/**
 * 모아보기 event fields (A안, user 2026-11-16): the event, then the dates of one of its rounds. The second field
 * shows once an event is picked; each of its rows says what that round added up to. The event field names the event
 * only: how many rounds it had is in the dates field next to it ("전체 13회", user 2026-11-16). Both are menus like
 * the item list (open below, scroll): two years of rounds were taller than the room under the field.
 */
export function EventFields({
  groups,
  group,
  round,
  onPick,
  tallies,
  unit,
  className,
}: {
  groups: EventGroup[];
  group?: EventGroup;
  round?: EventRound;
  /** `label` = the group label ("" = 모든 기록), `round` = a round id ("" = every round of it). */
  onPick: (label: string, round: string) => void;
  /** The whole group first, then each round in `group.rounds` order. */
  tallies: EventTally[];
  unit: string;
  className?: string;
}) {
  if (groups.length === 0) return null;
  const sub = (t: EventTally | undefined) => (t ? `${unit} ${t.count.toLocaleString("ko-KR")}번 · ${eok(t.spent)}` : "");
  const rows = group ? [{ id: NONE, name: `전체 ${group.rounds.length}회` }, ...group.rounds.map((r) => ({ id: r.id, name: roundName(group, r) }))] : [];
  return (
    <>
      <DropdownMenu>
        {/* Picked = the orange border alone: with the shadow edge under it the field had two edges. */}
        <DropdownMenuTrigger aria-label="이벤트" data-tip={group ? group.label : undefined} className={cn(MENU_TRIGGER, group && "border-primary/60 font-semibold shadow-none", className)}>
          <span className="truncate">{group ? group.label : "모든 기록"}</span>
          <ChevronDown className={MENU_ARROW} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" collisionAvoidance={BELOW} className="max-h-[min(16rem,var(--available-height))] w-56">
          <DropdownMenuRadioGroup value={group ? group.label : NONE} onValueChange={(next) => onPick(next === NONE ? "" : String(next), "")}>
            <DropdownMenuRadioItem value={NONE} closeOnClick>
              모든 기록
            </DropdownMenuRadioItem>
            {groups.map((g) => (
              <DropdownMenuRadioItem key={g.label} value={g.label} closeOnClick>
                <span className="truncate" data-tip={g.label}>
                  {g.label}
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* The widths of the row go on the box that comes and goes; the field fills it. */}
      {!!group && (
        <div className={cn("flex min-w-0", className)}>
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="세부 날짜" data-tip={round ? roundName(group, round) : rows[0].name} className={cn(MENU_TRIGGER, "flex-1")}>
              <span className="truncate">{round ? roundName(group, round) : rows[0].name}</span>
              <ChevronDown className={MENU_ARROW} aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" collisionAvoidance={BELOW} className="max-h-[min(20rem,var(--available-height))] w-72">
              <DropdownMenuRadioGroup value={round ? round.id : NONE} onValueChange={(next) => onPick(group.label, next === NONE ? "" : String(next))}>
                {rows.map((r, i) => {
                  const t = tallies[i];
                  return (
                    <DropdownMenuRadioItem key={r.id} value={r.id} closeOnClick className="gap-3 py-1.5">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={cn("truncate", i === 0 && "font-semibold")} data-tip={r.name}>
                          {r.name}
                        </span>
                        <span className="truncate text-xs text-muted-foreground" data-tip={sub(t)}>
                          {sub(t)}
                        </span>
                      </span>
                      {t && t.delta !== null && <Delta v={t.delta} className="text-[13px]" />}
                    </DropdownMenuRadioItem>
                  );
                })}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </>
  );
}

/**
 * One line under the 모아보기 fields while an event is picked (A안): the event, its rounds and dates, and what the
 * cards under it add up to. The profit reads "제외" when nothing in it had one.
 */
export function EventStrip({ group, round, tally, unit, deltaLabel, destroy }: { group: EventGroup; round?: EventRound; tally: EventTally; unit: string; deltaLabel: string; destroy?: number }) {
  const oldest = group.rounds.at(-1);
  const newest = group.rounds[0];
  const when = round ? roundName(group, round) : oldest && newest ? `${group.rounds.length}회 · ${roundDates(oldest.from, newest.to)}` : "";
  return (
    <Card className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-primary/40 bg-primary-soft/40 px-4 py-2.5 text-[13px] shadow-none">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-bold">
        <span className={cn(CHIP, "border-primary/50 bg-primary-soft text-primary-text")}>{group.label}</span>
        {when}
      </span>
      <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span>
          <span className="text-muted-foreground">{unit}</span> <b className="font-num whitespace-nowrap">{tally.count.toLocaleString("ko-KR")}번</b>
        </span>
        <span>
          <span className="text-muted-foreground">사용 메소</span> <b className="font-num whitespace-nowrap">{eok(tally.spent)}</b>
        </span>
        <span>
          <span className="text-muted-foreground">{deltaLabel}</span> {tally.delta === null ? <b className="text-muted-foreground">제외</b> : <Delta v={tally.delta} />}
        </span>
        {destroy !== undefined && (
          <span>
            <span className="text-muted-foreground">파괴</span> <b className="font-num whitespace-nowrap">{destroy}번</b>
          </span>
        )}
      </span>
    </Card>
  );
}

/** Under a card while an event (not one round) is picked: how many of its rounds the card was in ("샤타포스 4회 중 3회"). */
export function RoundsIn({ group, n }: { group: EventGroup; n: number }) {
  return <span className="mt-2 text-xs font-semibold text-primary-text">{`${group.name ? group.label : "이벤트"} ${group.rounds.length}회 중 ${n}회`}</span>;
}

/** A menu button that reads like the fields next to it. The `after` box makes it 40px tall to the finger. */
const MENU_TRIGGER =
  "relative inline-flex h-8 min-w-0 items-center tile-sm pr-8 pl-2.5 text-left text-[13px] text-foreground outline-none after:absolute after:inset-x-0 after:-inset-y-1 hover:bg-muted focus-visible:ring-3 focus-visible:ring-focus";

export type Sort = "spent" | "delta" | "recent";
const SORT_LABEL: Record<Sort, string> = { spent: "많이 쓴 순", delta: "이득 큰 순", recent: "최근 순" };

/**
 * 모아보기 order, and (star force) the low-star switch in the same menu (B안, user 2026-11-14). The button says when
 * low stars are hidden, so the switch is not lost inside the menu.
 */
export function SortMenu({ value, onChange, hideLow, onHideLow, className }: { value: Sort; onChange: (sort: Sort) => void; hideLow?: boolean; onHideLow?: (v: boolean) => void; className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="정렬" data-tip={`${SORT_LABEL[value]}${onHideLow && hideLow ? " · 12성 이상" : ""}`} className={cn(MENU_TRIGGER, className)}>
        <span className="truncate">
          {SORT_LABEL[value]}
          {onHideLow && hideLow ? " · 12성 이상" : ""}
        </span>
        <ChevronDown className={MENU_ARROW} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionAvoidance={BELOW} className="w-48">
        <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(next as Sort)}>
          {(Object.keys(SORT_LABEL) as Sort[]).map((sort) => (
            <DropdownMenuRadioItem key={sort} value={sort} closeOnClick>
              {SORT_LABEL[sort]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {onHideLow && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked={!!hideLow} onCheckedChange={(checked) => onHideLow(checked)}>
              12성 미만 숨기기
            </DropdownMenuCheckboxItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const BADGE = {
  event: "border-primary/50 bg-primary-soft text-primary-text",
  plain: "tile-edge text-muted-foreground",
};

/** What was on for one try. 샤타포스 = the discount and the destroy cut together, so it gets one badge of its own. */
export function TryBadges({ row, restored }: { row: SfRow; restored: boolean }) {
  const out: [string, string][] = [];
  if (row.set === "shining") out.push(["샤타포스", BADGE.event]);
  else {
    if (row.sale) out.push([`${row.sale}% 할인`, BADGE.event]);
    if (row.cut) out.push([`파괴 ${row.cut}% 감소`, BADGE.event]);
  }
  if (row.sr >= 100) out.push(["100% 성공", BADGE.event]);
  if (row.plus) out.push(["1+1", BADGE.event]);
  if (row.pr) out.push(["파괴 방지", BADGE.plain]);
  if (row.map) out.push(["이벤트맵", BADGE.plain]);
  if (restored) out.push(["확정 복구", BADGE.plain]);
  if (row.sc) out.push(["스타캐치", BADGE.plain]);
  if (row.via) out.push([row.via, BADGE.plain]);
  if (out.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {out.map(([label, css]) => (
        <span key={label} className={cn(CHIP, css)}>
          {label}
        </span>
      ))}
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-[1rem] border border-dashed border-border bg-card px-5 py-10 text-center text-sm text-muted-foreground">{children}</p>;
}
