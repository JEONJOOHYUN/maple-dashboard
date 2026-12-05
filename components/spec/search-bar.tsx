"use client";

// The search field and the recent-search pills of both 숨은 스펙업 tabs (개인 · 길드). They were two copies of the same
// markup; one copy keeps the two tabs from drifting apart, and the 길드 tab no longer loads the 개인 tab's module
// (its server action, accordion and pictures) just for these class strings.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { SwapLabel } from "@/components/ui/swap-icon";
import { SoftButton } from "@/components/ui/soft-button";
import { useStored } from "@/lib/use-stored";
import { cn } from "@/lib/utils";
import { useDropFocus } from "@/components/ui/focus-after";

/** One line for both tabs, so switching tabs never moves the tab row. */
export const SPEC_DESCRIPTION = "닉네임 · 길드 → 돈 거의 안 들이고 채울 수 있는데 놓친 스펙 찾기";

// A recent search is a pill of two buttons (open it · drop it). The pill, not the words in it, answers the pointer
// and the press, so both buttons stay still themselves.
const RECENT_PILL = "inline-flex items-center rounded-full border text-[13px] transition-[background-color,scale] has-[button:active]:scale-[0.96]";
const RECENT_PILL_ON = "border-primary bg-primary-soft text-primary-text [@media(hover:hover)]:has-[button:first-child:enabled:hover]:bg-primary/20";
const RECENT_PILL_OFF = "tile-edge bg-card [@media(hover:hover)]:has-[button:first-child:enabled:hover]:bg-muted";
const RECENT_NAME = "press-static rounded-l-full py-1.5 pr-1 pl-3 font-semibold disabled:opacity-50";
const RECENT_DROP = "press-static rounded-r-full py-1.5 pr-2.5 pl-1 opacity-60 transition-opacity hover:opacity-100";
// The search field: the box draws the edge (and the ring on focus), the input inside none. Searched with nothing in
// it, the edge and the words in it turn red until something is typed.
const SEARCH_BOX =
  "flex h-[50px] min-w-0 flex-1 items-center gap-2.5 rounded-lg tile-edge bg-card px-4 transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-focus";
// Important: the edge's own rules (`tile-edge`, the focus ring) are as specific as these.
const SEARCH_BOX_EMPTY = "border-destructive! ring-destructive/40!";
const SEARCH_INPUT = "h-[46px] min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground aria-invalid:placeholder:text-destructive";

const RECENT_MAX = 8;

/**
 * Recent searches kept in this browser (user, 2026-11-16: people come back to check a fix), newest first. `found` is
 * remembered whenever it changes; it must keep its identity between renders (a string, or an object from useMemo),
 * or it would be written again on every render. `isItem` and `same` should be module-level functions for the same
 * reason. Anything in storage that is not an item is left out, so an older or edited save cannot break the row.
 */
export function useRecent<T>(key: string, isItem: (x: unknown) => x is T, same: (a: T, b: T) => boolean, found: T | null) {
  const [stored, setStored] = useStored<T[]>(key, []);
  const valid = (prev: unknown): T[] => (Array.isArray(prev) ? prev.filter(isItem) : []);
  useEffect(() => {
    if (!found) return;
    setStored((prev) => [found, ...(Array.isArray(prev) ? prev.filter(isItem) : []).filter((x) => !same(x, found))].slice(0, RECENT_MAX));
  }, [found, isItem, same, setStored]);
  return {
    items: valid(stored),
    drop: (item: T) => setStored((prev) => valid(prev).filter((x) => !same(x, item))),
  };
}

type RecentRow<T> = {
  /** "최근 검색" */
  label: string;
  items: T[];
  keyOf: (item: T) => string;
  /** The pill of what is on the page now. */
  isOn: (item: T) => boolean;
  /** What a press puts in the field. */
  textOf: (item: T) => string;
  /** The name button's words. */
  nameOf: (item: T) => ReactNode;
  dropLabel: (item: T) => string;
  open: (item: T) => void;
  drop: (item: T) => void;
};

/**
 * The search form and, under it, the recent searches. The parent owns the transition (its pending state also dims the
 * result and, on the 개인 tab, spins "다시 조회"), so it hands in `pending` and what a search does.
 */
export function SearchBar<T>({
  initial,
  label,
  emptyText,
  maxLength,
  pending,
  onSearch,
  recent,
}: {
  initial: string;
  /** The field's name for screen readers and its placeholder: "캐릭터 닉네임". */
  label: string;
  /** "닉네임 먼저 입력" */
  emptyText: string;
  maxLength: number;
  pending: boolean;
  /** Called with the trimmed text, never empty. */
  onSearch: (q: string) => void;
  recent: RecentRow<T>;
}) {
  const [text, setText] = useState(initial);
  // The button stays on with an empty field: pressing it says what is missing, in the field itself (no line pushed in).
  const [empty, setEmpty] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const dropFocus = useDropFocus();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    if (q) return onSearch(q);
    setEmpty(true);
    field.current?.focus();
  };

  return (
    <>
      <form onSubmit={submit} className="flex gap-2" role="search">
        {/* The button's corner, and on focus the site's ring in place of the edge (the input itself draws none). */}
        <label className={cn(SEARCH_BOX, empty && SEARCH_BOX_EMPTY)}>
          <Search className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">{label}</span>
          <input
            ref={field}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setEmpty(false);
            }}
            placeholder={empty ? emptyText : label}
            aria-invalid={empty || undefined}
            maxLength={maxLength}
            autoComplete="off"
            spellCheck={false}
            className={SEARCH_INPUT}
          />
          {empty && (
            <span role="alert" className="sr-only">
              {emptyText}
            </span>
          )}
        </label>
        <SoftButton
          type="submit"
          disabled={pending}
          className="flex h-[50px] shrink-0 items-center justify-center rounded-lg bg-primary px-[22px] text-[15px] font-bold text-primary-foreground disabled:opacity-50"
        >
          {/* Both states share one box, so the button keeps its width and the field beside it does not shrink. */}
          <SwapLabel
            on={pending}
            from="검색"
            to={
              <>
                <Spinner />
                조회 중
              </>
            }
          />
        </SoftButton>
      </form>

      {/* The browser's list is not known to the server, so the row is there only after the page loads. It just shows:
          an entrance on something the visitor did not ask for was noise (user, 2026-11-22). */}
      {recent.items.length > 0 && (
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-xs text-muted-foreground">{recent.label}</span>
          {recent.items.map((item) => (
            <span key={recent.keyOf(item)} className={cn(RECENT_PILL, recent.isOn(item) ? RECENT_PILL_ON : RECENT_PILL_OFF)}>
              <SoftButton
                type="button"
                onClick={() => {
                  setText(recent.textOf(item));
                  recent.open(item);
                }}
                disabled={pending}
                className={RECENT_NAME}
              >
                {recent.nameOf(item)}
              </SoftButton>
              <button
                type="button"
                data-drop-row={`recent-${label}`}
                onClick={(e) => {
                  // The last one gone takes the list away: the search field goes on.
                  dropFocus(e.currentTarget, () => field.current);
                  recent.drop(item);
                }}
                aria-label={recent.dropLabel(item)}
                className={RECENT_DROP}
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
    </>
  );
}
