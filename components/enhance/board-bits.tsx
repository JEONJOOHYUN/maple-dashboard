"use client";

// What the star force board and the potential board share: the period, the sync wiring and its banners, the tab row.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AlertCircle, RefreshCw, Search, SlidersHorizontal, X } from "lucide-react";
import { eok } from "@/components/ev/ui";
import { Card, Empty } from "@/components/enhance/parts";
import { BELOW } from "@/components/ui/menu-select";
import { SteadyText } from "@/components/ui/steady-text";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";
import { InputGroupAddon, InputGroupButton } from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Digits } from "@/components/ui/digits";
import { Reveal } from "@/components/ui/reveal";
import { Spinner } from "@/components/ui/spinner";
import { SwapIcon } from "@/components/ui/swap-icon";
import type { ApiErrorKind } from "@/lib/enhance/client";
import { plainName } from "@/lib/enhance/dict";
import { DAY, addDays, dayStart, kstDate, kstStamp } from "@/lib/kst";
import type { HistorySync, SyncSnap } from "@/lib/enhance/sync";
import { GROUP_LABEL, WORLD_GROUPS, type GroupTally, type WorldGroup } from "@/lib/enhance/worlds";
import { useNow } from "@/lib/use-now";
import { useStored } from "@/lib/use-stored";
import { cn } from "@/lib/utils";
import { SoftButton } from "@/components/ui/soft-button";

type PeriodId = "7d" | "30d" | "1y" | "all" | "custom";
// `short` = what the button says: the row also holds the "계산 기준" button.
const PERIODS: { id: PeriodId; label: string; short: string; days: number }[] = [
  { id: "7d", label: "최근 7일", short: "7일", days: 7 },
  { id: "30d", label: "최근 30일", short: "30일", days: 30 },
  { id: "1y", label: "최근 1년", short: "1년", days: 365 },
  // The API keeps two years.
  { id: "all", label: "전체 2년", short: "2년", days: 730 },
  { id: "custom", label: "기간 설정", short: "기간 설정", days: 0 },
];

const ERRORS: Record<ApiErrorKind, string> = {
  badKey: "API 키가 올바르지 않음 → 키 다시 입력",
  quota: "이 키의 호출 한도 초과 (개발 단계 키 = 하루 1,000건) → 받은 기록까지만 표시 · 내일 이어받기",
  param: "넥슨 API 응답 오류 → 받은 기록까지만 표시",
  busy: "넥슨 API 점검 중 → 받은 기록까지만 표시",
  network: "넥슨 서버 연결 실패 → 받은 기록까지만 표시",
  failed: "넥슨 API 응답 오류 → 받은 기록까지만 표시",
};

// 16px on a phone: iOS zooms the page in on a field with smaller text.
const dateInput = "h-8 rounded-md border border-border bg-background px-2 text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-focus sm:text-[13px]";
// The `after` box makes the 32px button 40px tall to the finger.
const plainButton =
  "relative h-8 tile-sm px-2.5 text-[13px] text-foreground outline-none after:absolute after:inset-x-0 after:-inset-y-1 hover:bg-muted focus-visible:ring-3 focus-visible:ring-focus";

type PeriodState = ReturnType<typeof usePeriod>;

/** The period both boards look at (kept in the browser, so the two tabs and the next visit agree). */
export function usePeriod() {
  // The boards only render after hydration, so the clock is never 0 here.
  const today = kstDate(useNow());
  const oldest = addDays(today, -729);
  // Opens on everything the API keeps (user, 2026-11-13): a service-stage key takes two years in seconds. A period
  // picked before stays as it was saved.
  const [period, setPeriod] = useStored<PeriodId>("enhance:period", "all");
  const [custom, setCustom] = useStored<{ from: string; to: string }>("enhance:custom", { from: "", to: "" });
  const days = PERIODS.find((p) => p.id === period)?.days ?? 730;
  const clamp = (d: string) => (d < oldest ? oldest : d > today ? today : d);
  const to = period === "custom" && custom.to ? clamp(custom.to) : today;
  const from = period === "custom" ? clamp(custom.from && custom.from <= to ? custom.from : addDays(to, -29)) : addDays(today, -(days - 1));
  const label = period === "custom" ? `${from} ~ ${to}` : (PERIODS.find((p) => p.id === period)?.label ?? "");
  return { period, setPeriod, custom, setCustom, today, oldest, from, to, label };
}

/** The records of the period, `from` 00:00 to the end of `to` (KST days). */
export function inPeriodOf<R extends { t: number }>(rows: R[], from: string, to: string): R[] {
  const start = dayStart(from);
  const end = dayStart(to) + DAY;
  return rows.filter((r) => r.t >= start && r.t < end);
}

/** Runs the sync for the period. `refresh()` asks NEXON again even when today was fetched a moment ago; a period change does not. */
export function useSync<T extends { t: number; who: string; item: string }>(sync: HistorySync<T>, from: string, to: string, serverSnapshot: () => SyncSnap<T>) {
  const snap = useSyncExternalStore(sync.subscribe, sync.getSnapshot, serverSnapshot);
  const [tick, setTick] = useState(0);
  const seen = useRef(0);
  useEffect(() => {
    const force = tick !== seen.current;
    seen.current = tick;
    sync.load(from, to, force);
    return () => sync.stop();
  }, [sync, from, to, tick]);
  return { snap, loading: snap.status === "loading" || snap.status === "idle", refresh: () => setTick((n) => n + 1) };
}

/**
 * Rows (user, 2026-11-13). First: `lead` (the star force · potential switch) on the left, when the records were
 * read (`at`, ms; 0 = not yet) and the refresh button on the right. Second, under the switch: the period buttons on the left, `aside` (the
 * "계산 기준" button) on the right. The date fields come last. The world groups are not here: they are the top
 * line of the summary card (WorldStrip).
 * Changing or forgetting the key is in the menu next to the page title.
 */
export function PeriodBar({
  state,
  at,
  loading,
  onRefresh,
  lead,
  aside,
}: {
  state: PeriodState;
  at: number;
  loading: boolean;
  onRefresh: () => void;
  lead?: ReactNode;
  aside?: ReactNode;
}) {
  const { period, setPeriod, custom, setCustom, today, oldest, from, to } = state;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        {lead}
        <div className="ml-auto flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {!loading && at > 0 && <span>{kstStamp(at)} 조회</span>}
          <SoftButton type="button" onClick={onRefresh} disabled={loading} className={cn(plainButton, "inline-flex items-center gap-1.5 pl-2 disabled:opacity-50")}>
            <SwapIcon on={loading} from={<RefreshCw className="size-3.5" aria-hidden="true" />} to={<Spinner size={14} />} />
            새로 고침
          </SoftButton>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="기간" className="flex flex-wrap gap-0.5 rounded-xl bg-muted p-1">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-label={p.label}
                aria-pressed={period === p.id}
                onClick={() => setPeriod(p.id)}
                // The transparent border is the picked button's edge where shadows are not drawn (forced colours).
                className={cn(
                  "h-8 rounded-lg border border-transparent px-[9px] text-[13px] transition-[background-color,color,box-shadow,scale] outline-none focus-visible:ring-3 focus-visible:ring-focus active:scale-[0.96]",
                  period === p.id ? "bg-card font-bold text-primary-text shadow-tile" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <SteadyText>{p.short}</SteadyText>
              </button>
            ))}
          </div>
        </div>
        {aside}
      </div>
      <Reveal open={period === "custom"} className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
        <input type="date" aria-label="시작일" value={custom.from || from} min={oldest} max={to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className={dateInput} />
        ~
        <input type="date" aria-label="종료일" value={custom.to || to} min={oldest} max={today} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className={dateInput} />
      </Reveal>
    </>
  );
}

/** World groups left out of both boards, remembered in this browser. Event worlds start left out (user, 2026-11-12). */
export function useGroupsOff() {
  const [off, setOff] = useStored<WorldGroup[]>("enhance:groupsOff", ["event"]);
  // From what is saved, not from what this render saw: two presses in a row must both count.
  const toggle = useCallback((id: WorldGroup) => setOff((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id])), [setOff]);
  return [off, toggle] as const;
}

const NO_GROUPS: WorldGroup[] = [];

/**
 * The world groups to list for an account: the ones in the period on screen plus every group its records were ever
 * seen in (kept in this browser, shared by the two boards). Without this the whole row went away when the period was
 * made short enough to hold regular-world records only, and came back on a longer one (user, 2026-11-13: "월드는
 * 어디갔어?"). A group with nothing in the period is listed with no amount.
 */
export function useKnownGroups(account: string, tallies: GroupTally[]): GroupTally[] {
  const [seen, setSeen] = useStored<WorldGroup[]>(`enhance:groupsSeen:${account}`, NO_GROUPS);
  useEffect(() => {
    const fresh = tallies.map((t) => t.id).filter((id) => !seen.includes(id));
    if (fresh.length > 0) setSeen((prev) => [...new Set([...prev, ...fresh])]);
  }, [tallies, seen, setSeen]);
  return useMemo(
    () => WORLD_GROUPS.filter((id) => seen.includes(id) || tallies.some((t) => t.id === id)).map((id) => tallies.find((t) => t.id === id) ?? { id, n: 0, spent: 0 }),
    [seen, tallies]
  );
}

/** Nothing to tell apart when every record is a regular-world one. A seasonal or event group shows even alone:
 * that is how one sees what the records are, and the only place to leave them out. */
const worldsShown = (tallies: GroupTally[], off: WorldGroup[]) => !tallies.every((t) => t.id === "regular" && !off.includes(t.id));

/**
 * 일반 · 챌린저스 · 버닝 · 이벤트, as the top line of the summary card (user, 2026-11-13: they filter the numbers of
 * that card, so that is where they are): press to leave a group out of everything below. Each shows the meso it
 * holds (no counts), so what was spent in a seasonal or event world reads apart from the rest. A group that is
 * switched off stays listed, so it can be switched back on. Nothing when there is nothing to tell apart.
 */
export function WorldStrip({ tallies, off, onToggle }: { tallies: GroupTally[]; off: WorldGroup[]; onToggle: (id: WorldGroup) => void }) {
  if (!worldsShown(tallies, off)) return null;
  return (
    <div className="border-b border-border px-5 py-2.5 lg:px-7">
      <WorldChips tallies={tallies} off={off} onToggle={onToggle} />
    </div>
  );
}

function WorldChips({ tallies, off, onToggle }: { tallies: GroupTally[]; off: WorldGroup[]; onToggle: (id: WorldGroup) => void }) {
  return (
    <div role="group" aria-label="월드" className="flex max-w-full flex-wrap gap-[3px]">
      {tallies.map(({ id, spent }) => {
        const on = !off.includes(id);
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(id)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] transition-[background-color,color,filter,scale] outline-none focus-visible:ring-3 focus-visible:ring-focus",
              on ? "bg-primary-soft font-bold text-primary-text hover:brightness-95 dark:hover:brightness-125" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <SteadyText>{GROUP_LABEL[id]}</SteadyText>
            {spent > 0 && <span className="font-num text-xs font-semibold">{eok(spent)}</span>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * "계산 기준": what the numbers are worked out with (MVP · PC room, the price of a prime cube), set once and rarely
 * changed — one button that says what is set now and opens a small window, at the right end of the row (user, 2026-11-13).
 */
export function BasisButton({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger className={cn(plainButton, "ml-auto inline-flex items-center gap-1.5 pl-2")}>
        <SlidersHorizontal className="size-3.5" aria-hidden="true" />
        계산 기준
        <span className="text-muted-foreground">{summary}</span>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="계산 기준" className="w-72 gap-3.5 p-3.5">
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** One setting of the window: its name on the left, the control on the right. */
export function BasisRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[13px]">
      <span>{label}</span>
      {children}
    </div>
  );
}

/** A plain on · off switch (no box around it). */
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn(
        "press-static relative flex h-6 w-10 shrink-0 rounded-full p-0.5 outline-none transition-colors after:absolute after:-inset-2 focus-visible:ring-3 focus-visible:ring-focus",
        on ? "bg-primary" : "bg-input shadow-[inset_0_0_0_1px_var(--control)]"
      )}
    >
      {/* Moved by a transform, so the knob slides and a second press half-way turns it round. */}
      <span className={cn("size-5 rounded-full bg-white shadow-sm transition-transform", on ? "translate-x-4" : "ring-1 ring-control")} />
    </button>
  );
}

/** "기록 받는 중 n / m" while loading; what went wrong, with the way out, on an error. `unit` = what done / total count. */
export function SyncBanners({ snap, unit, onRetry, onForget }: { snap: Pick<SyncSnap<unknown>, "status" | "done" | "total" | "error">; unit: string; onRetry: () => void; onForget: () => void }) {
  const loading = snap.status === "loading" || snap.status === "idle";
  const error = snap.status === "error" ? snap.error : null;
  return (
    <>
      {loading && (
        <div role="status" className="flex flex-col gap-2 tile px-4 py-3">
        <span className="flex items-center gap-2 text-[13px]">
          <Spinner className="text-primary-text" />
          기록 받는 중
          {snap.total > 0 && (
            <b className="font-num">
              {/* Counts up many times a second: digits of one width, so the line does not shake. */}
              <Digits>{snap.done.toLocaleString("ko-KR")}</Digits> / <Digits>{snap.total.toLocaleString("ko-KR")}</Digits>
              {unit}
            </b>
          )}
        </span>
        <span className="h-1.5 overflow-hidden rounded-full bg-muted">
          <span className="block h-full rounded-full bg-primary transition-[width]" style={{ width: `${snap.total ? (snap.done / snap.total) * 100 : 0}%` }} />
        </span>
      </div>
      )}
      {/* The same corners as the loading tile it takes the place of. */}
      {!!error && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[1rem] border border-destructive/40 bg-destructive/10 px-4 py-3 text-[13px]">
          <AlertCircle className="size-4 shrink-0 text-destructive" aria-hidden="true" />
          <span className="min-w-0 flex-1 basis-48 font-semibold">{ERRORS[error]}</span>
          <button type="button" onClick={error === "badKey" ? onForget : onRetry} className={cn(plainButton, "px-3 font-semibold")}>
            {error === "badKey" ? "키 다시 입력" : "다시 시도"}
          </button>
        </div>
      )}
    </>
  );
}

/**
 * What a board shows when nothing of the period is counted: once the records are in (`done`), a note that only
 * switched-off world groups have any (`any`, with the groups to switch them back on), or `empty`.
 */
export function NothingCounted({ done, any, tallies, off, onToggle, empty }: { done: boolean; any: boolean; tallies: GroupTally[]; off: WorldGroup[]; onToggle: (id: WorldGroup) => void; empty: string }) {
  if (!done) return null;
  return any ? (
    <Card>
      <WorldStrip tallies={tallies} off={off} onToggle={onToggle} />
      <p className="px-5 py-10 text-center text-sm text-muted-foreground">꺼 둔 월드의 기록만 있음</p>
    </Card>
  ) : (
    <Empty>{empty}</Empty>
  );
}

/** The top of a board's summary card: the meso spent in the period, the big number, and the board's boxes next to it. */
/**
 * The boxes are one width (user, 2026-12-06): three in a row, or four (two by two on a phone). They stand beside the
 * big number from 1280px only: at 1024 a quarter of that column (79px) cut the profit to "−81…".
 */
export function SpentSummary({ label, spent, tiles }: { label: string; spent: number; tiles: { label: string; value: string; css?: string }[] }) {
  return (
    <div className="grid items-end gap-5 p-5 lg:p-7 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="flex flex-col gap-1.5">
        {/* The meso spent is the big number on both boards; the star force profit is one of the boxes (user, 2026-11-13). */}
        <span className="text-[13px] text-muted-foreground">사용 메소 · {label}</span>
        <span className="flex flex-wrap items-baseline gap-x-2">
          <b className="font-num text-[38px] leading-[1.05] lg:text-[52px]">{eok(spent)}</b>
          <span className="text-sm text-muted-foreground">메소</span>
        </span>
      </div>
      <div className={cn("grid gap-2.5", tiles.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}>
        {tiles.map((t) => (
          // The number sits on the box's floor: a label on two lines in a narrow box keeps the numbers of a row level.
          <div key={t.label} className="flex min-w-0 flex-col justify-between gap-1 rounded-lg bg-muted px-3 py-2.5">
            <span className="text-xs text-muted-foreground">{t.label}</span>
            <b className={cn("truncate font-num text-lg", t.css)} data-tip={t.value}>
              {t.value}
            </b>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Whether an item passes the 모아보기 filter: the one picked in the list, else any name that has the typed text in it. */
export const itemMatches = (name: string, filter: ItemFilterState) => (filter.picked ? name === filter.picked : plainName(name).includes(plainName(filter.query)));

type ItemFilterState = { query: string; picked: string };
export const NO_ITEM_FILTER: ItemFilterState = { query: "", picked: "" };

/**
 * The filter as it applies to the items on screen now: an item picked earlier that is no longer among them (another
 * period, a world group switched off, the low-star switch) is dropped. Left in, the list would read "모든 아이템"
 * while every card stayed hidden behind a name that is not there (Codex review, 2026-11-12).
 */
export const liveFilter = (filter: ItemFilterState, names: string[]): ItemFilterState => (filter.picked && !names.includes(filter.picked) ? { ...filter, picked: "" } : filter);

/**
 * One field to find a name (user, 2026-11-14 — B안: the item search and the item list are one field, the character
 * the same way). Typing narrows the list under it ("언" → 컴플리트 언더컨트롤, spaces ignored) but filters nothing yet;
 * a name is taken with a click or the arrow keys and Enter, the arrow opens every name, the cross or an emptied box
 * shows everything again. `free` (items): Enter with no name taken keeps every name that has the text in it.
 * The box shows the filter in force: text typed and left without Enter goes back to it when the list closes.
 */
function NamePick({
  label,
  allLabel,
  names,
  value,
  onChange,
  free = false,
  className,
}: {
  label: string;
  allLabel: string;
  names: string[];
  value: ItemFilterState;
  onChange: (next: ItemFilterState) => void;
  free?: boolean;
  className?: string;
}) {
  const all = useMemo(() => [...new Set(names)].sort((a, b) => a.localeCompare(b, "ko")), [names]);
  // null = not typing: the box shows the filter in force.
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const highlighted = useRef<string | undefined>(undefined);
  const shown = text ?? (value.picked || value.query);
  const close = () => {
    setOpen(false);
    setText(null);
    highlighted.current = undefined;
  };
  return (
    <Combobox
      items={all}
      value={value.picked || null}
      onValueChange={(next) => {
        setText(null);
        onChange({ query: "", picked: typeof next === "string" ? next : "" });
      }}
      inputValue={shown}
      onInputValueChange={(next, details) => {
        // Only what is typed, or the cross. Base UI also writes the picked name in (which `shown` already is) and
        // empties the box as the list closes ("input-clear"): taken as the user's, that undid an Enter search.
        if (details.reason !== "input-change" && details.reason !== "clear-press") return;
        setText(next);
        highlighted.current = undefined;
        if (next === "") onChange(NO_ITEM_FILTER);
      }}
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
      onItemHighlighted={(item) => {
        highlighted.current = typeof item === "string" ? item : undefined;
      }}
      filter={(item, query) => plainName(String(item)).includes(plainName(query))}
      autoHighlight={!free}
    >
      <ComboboxInput
        aria-label={label}
        placeholder={allLabel}
        showClear={shown !== ""}
        // Left with the list shut (nothing matched to open it): back to the filter in force, as closing does.
        onBlur={() => {
          if (!open) setText(null);
        }}
        onKeyDown={(e) => {
          if (!free || e.key !== "Enter" || highlighted.current || text === null) return;
          // The Enter that ends a Hangul syllable is not the search: Base UI holds the syllable back until the
          // composition ends, so the text was one letter short (Codex review, 2026-11-14). The next Enter searches.
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          e.preventDefault();
          // What the box shows, rather than the last state: the composed syllable is in it.
          const query = e.currentTarget.value.trim();
          onChange(query ? { query, picked: "" } : NO_ITEM_FILTER);
          close();
        }}
        // The typed text is 16px on a phone: iOS zooms the page in on a field with smaller text.
        className={cn("h-8 rounded-md border-border bg-card text-[13px] dark:bg-card [&_input]:text-base sm:[&_input]:text-[13px]", className)}
      >
        <InputGroupAddon align="inline-start">
          <Search className="size-3.5" aria-hidden="true" />
        </InputGroupAddon>
        {/* Base UI's cross shows only for a name taken from the list: a typed search gets the same cross here. */}
        {text === null && !value.picked && value.query && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              data-slot="combobox-clear"
              size="icon-xs"
              variant="ghost"
              aria-label={`${label} 검색 지우기`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange(NO_ITEM_FILTER)}
            >
              <X aria-hidden="true" />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </ComboboxInput>
      <ComboboxContent collisionAvoidance={BELOW} className="w-64">
        <ComboboxEmpty>없음</ComboboxEmpty>
        <ComboboxList>
          {(name: string) => (
            <ComboboxItem key={name} value={name} className="text-[13px]">
              <span className="truncate" data-tip={name}>
                {name}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/** The item field of 모아보기 and the 내역 lists: a name from the list, or (Enter) every name with the typed text. */
export function ItemFilter({ names, value, onChange, className }: { names: string[]; value: ItemFilterState; onChange: (next: ItemFilterState) => void; className?: string }) {
  return <NamePick label="아이템" allLabel="모든 아이템" names={names} value={value} onChange={onChange} free className={className} />;
}

/** The character field, the same field as the items' (user, 2026-11-14): one name from the list. */
export function CharacterFilter({ names, value, onChange, className }: { names: string[]; value: string; onChange: (name: string) => void; className?: string }) {
  return <NamePick label="캐릭터" allLabel="모든 캐릭터" names={names} value={{ query: "", picked: value }} onChange={(next) => onChange(next.picked)} className={className} />;
}

/** Widths in a filter row: shared by the phone (two to a row) and wider screens (their own width). */
export const PICK_W = {
  who: "min-w-[9.5rem] flex-1 sm:w-40 sm:flex-none",
  item: "min-w-[9.5rem] flex-1 sm:w-52 sm:flex-none",
  // The event and its dates: wrap to the next row on a phone rather than shrinking to "모든…".
  event: "min-w-[9.5rem] flex-1 sm:min-w-0 sm:flex-none",
};

/**
 * The item names in the records of one character (every character's when `who` is ""), in Korean order: the item
 * field of a 내역 list. It goes over every record of the period, so it is kept between renders (turning a page).
 */
export function useItemNames(entries: { row: { who: string; item: string } }[], who: string): string[] {
  return useMemo(() => [...new Set(entries.filter((e) => !who || e.row.who === who).map((e) => e.row.item))].sort((a, b) => a.localeCompare(b, "ko")), [entries, who]);
}

/** One page of a 내역 list, newest first: the records come oldest first. */
export const newestPage = <T,>(list: T[], page: { from: number; to: number }): T[] => list.slice(list.length - page.to, list.length - page.from).reverse();

/** Cards on one page of a 모아보기 grid (four rows of three) and rows on one page of a 내역 list. */
export const CARD_PAGE = 12;
export const ROW_PAGE = 50;
