"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronDown, Minus, Plus, X } from "lucide-react";
import { arrowTurn, dashedHover, pct, stepButton } from "@/components/ev/ui";
import { ALL_STAT_CATS, OPTION_GROUPS, type CustomCond, type SlotOption } from "@/lib/ev/potential";
import { useDropFocus } from "@/components/ui/focus-after";
import { Reveal } from "@/components/ui/reveal";
import { Digits } from "@/components/ui/digits";
import { SoftButton } from "@/components/ui/soft-button";
import { cn } from "@/lib/utils";

const MAX_SETS = 4;
const MAX_CONDS = 3;

/** "보스 데미지 60%" · "공격력 +32" · "쓸만한 샤프 아이즈 1줄" (for the goal line). */
export function condText(option: SlotOption | undefined, min: number): string {
  if (!option) return "";
  if (option.label.endsWith(" +")) return `${option.label}${min}`;
  return `${option.label.replace(/ %$/, "")} ${min}${option.unit}`;
}

// Off at the end of the totals, it keeps the focus (SoftButton). No pointer events while off: no hand cursor over a
// press that does nothing (`disabled:` matches SoftButton's data-disabled; stepButton dims it).
const step = cn(stepButton, "size-10 rounded-lg bg-card disabled:pointer-events-none");

/** − / + of a row: off at the end of the totals. */
function Step({ label, off, onPress, children }: { label: string; off: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <SoftButton type="button" aria-label={label} disabled={off} onClick={onPress} className={step}>
      {children}
    </SoftButton>
  );
}

/**
 * "직접" goal builder: each set looks like the in-game potential box. A row is one option with the total it must
 * reach over the three lines; only options the slot can roll are offered, and the stepper moves through totals that exist.
 */
export function CustomGoal({
  options,
  sets,
  onChange,
  chanceOf,
  slotLabel,
  gradeLabel,
  gradeClass = "text-emerald-300",
}: {
  options: SlotOption[];
  sets: CustomCond[][];
  onChange: (sets: CustomCond[][]) => void;
  chanceOf: (set: CustomCond[]) => number;
  slotLabel: string;
  gradeLabel: string;
  /** The grade's colour as it reads on the dark head of a set (the head is dark in both themes). */
  gradeClass?: string;
}) {
  // Which row is choosing an option: row = index to replace, or the set's length to add one.
  const [picking, setPicking] = useState<{ set: number; row: number } | null>(null);
  const byCat = new Map(options.map((o) => [o.cat, o]));
  const root = useRef<HTMLDivElement>(null);
  /** A control of set `si` as the page stands now (rows are numbered as drawn). */
  const inSet = (si: number, selector: string) => root.current?.querySelector<HTMLElement>(`[data-set="${si}"] ${selector}`) ?? null;
  // The row whose button takes the focus when a list closes on a pick (null = the control just above the list).
  const back = useRef<number | null>(null);
  const dropFocus = useDropFocus();

  const setConds = (si: number, conds: CustomCond[]) => onChange(sets.map((s, i) => (i === si ? conds : s)));
  const pick = (si: number, row: number, option: SlotOption) => {
    const conds = [...sets[si]];
    conds[row] = { cat: option.cat, min: option.base };
    setConds(si, conds);
    setPicking(null);
  };

  return (
    <div ref={root} className="flex flex-col gap-2.5">
      {sets.map((conds, si) => {
        const p = chanceOf(conds);
        // An empty set has nothing to show but the list, so it stays open.
        const open = conds.length === 0 ? { set: si, row: 0 } : picking?.set === si ? picking : null;
        return (
          <div key={si} className="flex flex-col gap-2.5">
            {si > 0 && (
              <div className="flex items-center gap-2.5 text-xs font-bold text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                또는
                <span className="h-px flex-1 bg-border" />
              </div>
            )}
            <div data-set={si} className="flex flex-col overflow-hidden rounded-lg border border-zinc-900 dark:border-zinc-600">
              <div className="flex items-center gap-2 bg-zinc-900 py-1.5 pr-1.5 pl-3 text-white">
                <b className="text-[13px]">세트 {si + 1}</b>
                <span className={cn("text-xs font-bold", gradeClass)}>{gradeLabel}</span>
                <span className="ml-auto text-xs text-zinc-300">
                  {conds.length ? (
                    <>
                      1번에{" "}
                      <b className="font-num text-white">
                        <Digits>{pct(p)}</Digits>
                      </b>
                    </>
                  ) : (
                    "옵션 고르기"
                  )}
                </span>
                {sets.length > 1 ? (
                  <button
                    type="button"
                    aria-label={`세트 ${si + 1} 지우기`}
                    data-drop-row="goal-sets"
                    onClick={(e) => {
                      // One set left has no 지우기: "+ 세트 추가" takes the focus, or that set's first control.
                      dropFocus(e.currentTarget, () => root.current?.querySelector<HTMLElement>("[data-add-set]") ?? inSet(0, "button"));
                      onChange(sets.filter((_, i) => i !== si));
                      setPicking(null);
                    }}
                    // 32px to look at, 40px to press (the head keeps 6px round it).
                    className="relative flex size-8 items-center justify-center rounded-md outline-none after:absolute after:-inset-1 hover:bg-white/15 focus-visible:ring-3 focus-visible:ring-white/50"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                ) : (
                  <span className="h-8 w-1.5" />
                )}
              </div>

              {conds.map((cond, ri) => {
                const option = byCat.get(cond.cat);
                if (!option) return null;
                const at = option.sums.indexOf(cond.min);
                const move = (d: number) => setConds(si, conds.map((c, i) => (i === ri ? { ...c, min: option.sums[at + d] } : c)));
                const replacing = open?.row === ri;
                return (
                  <div key={cond.cat} className="flex flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2.5">
                    <button
                      type="button"
                      data-swap={ri}
                      aria-expanded={replacing}
                      aria-label={`${option.label} · 다른 옵션으로 바꾸기`}
                      onClick={() => setPicking(replacing ? null : { set: si, row: ri })}
                      className={cn(
                        // The arrow's ink is 8px in a 16px box: 4px less padding on its side looks even.
                        "flex h-10 min-w-0 flex-1 basis-[150px] items-center justify-between gap-2 rounded-lg border bg-card pr-2 pl-3 text-left text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-focus",
                        replacing ? "border-primary text-primary-text" : "tile-edge hover:border-primary/60"
                      )}
                    >
                      <span data-tip={option.label} className="truncate">
                        {option.label}
                      </span>
                      <ChevronDown size={16} className={cn("shrink-0 text-muted-foreground", arrowTurn, replacing && "rotate-180")} aria-hidden="true" />
                    </button>
                    <div className="ml-auto flex items-center gap-1.5">
                      <Step label={`${option.label} 낮추기`} off={at <= 0} onPress={() => move(-1)}>
                        <Minus size={16} aria-hidden="true" />
                      </Step>
                      <b className="w-[5.5rem] text-center font-num text-[15px]">
                        <Digits>{cond.min}</Digits>
                        {option.unit} 이상
                      </b>
                      <Step label={`${option.label} 올리기`} off={at >= option.sums.length - 1} onPress={() => move(1)}>
                        <Plus size={16} aria-hidden="true" />
                      </Step>
                      <button
                        type="button"
                        data-drop-row={`goal-${si}`}
                        aria-label={`${option.label} 빼기`}
                        onClick={(e) => {
                          // An emptied set opens its list: its first option takes the focus.
                          dropFocus(e.currentTarget, () => inSet(si, ".reveal button:enabled"));
                          setConds(si, conds.filter((_, i) => i !== ri));
                          setPicking(null);
                        }}
                        className="flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-focus"
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}

              <div className="flex flex-col gap-2.5 bg-muted/40 px-3 py-2.5">
                {conds.length > 0 && conds.length < MAX_CONDS && (
                  <button
                    type="button"
                    aria-expanded={open?.row === conds.length}
                    onClick={() => setPicking(open?.row === conds.length ? null : { set: si, row: conds.length })}
                    className={cn(
                      "flex h-10 items-center justify-between gap-2 rounded-lg border pr-2 pl-3 text-[13px] font-semibold outline-none focus-visible:ring-3 focus-visible:ring-focus",
                      open?.row === conds.length ? "border-primary bg-primary-soft text-primary-text" : cn("border-dashed border-border text-muted-foreground", dashedHover)
                    )}
                  >
                    + 옵션 추가
                    <ChevronDown size={16} className={cn("shrink-0", arrowTurn, open?.row === conds.length && "rotate-180")} aria-hidden="true" />
                  </button>
                )}
                <Reveal open={!!open} className="flex flex-col gap-2.5" returnFocus={() => (back.current === null ? null : inSet(si, `[data-swap="${back.current}"]`))}>
                {open &&
                  OPTION_GROUPS.map((group) => {
                    const list = options.filter((o) => o.group === group.id);
                    if (!list.length) return null;
                    return (
                      <div key={group.id} className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold text-muted-foreground">{group.label}</span>
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                          {list.map((o) => {
                            // Already in this set (other than the row being replaced): one row per option.
                            const used = conds.some((c, i) => c.cat === o.cat && i !== open.row);
                            const current = conds[open.row]?.cat === o.cat;
                            return (
                              <button
                                key={o.cat}
                                type="button"
                                data-tip={o.label}
                                disabled={used}
                                aria-pressed={current}
                                onClick={() => {
                                  // A replaced row is drawn again, and a set's last option takes "+ 옵션 추가" away:
                                  // the focus goes to the row itself. Otherwise to "+ 옵션 추가", just above the list.
                                  back.current = open.row < conds.length || conds.length + 1 >= MAX_CONDS ? open.row : null;
                                  if (current) setPicking(null);
                                  else pick(si, open.row, o);
                                }}
                                className={cn(
                                  "h-10 min-w-0 truncate rounded-lg border px-2 text-[13px] outline-none focus-visible:ring-3 focus-visible:ring-focus",
                                  current
                                    ? "border-primary bg-primary-soft font-bold text-primary-text"
                                    : used
                                      ? "tile-edge bg-muted text-muted-foreground"
                                      : "tile-edge bg-card hover:border-primary/60"
                                )}
                              >
                                {o.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </Reveal>
                {conds.length === 0 && <span className="text-[11px] text-pretty text-muted-foreground">{slotLabel}에 뜨는 옵션만 · 한 세트에 3개까지</span>}
                {conds.some((c) => ALL_STAT_CATS.has(c.cat)) && <span className="text-[11px] text-pretty text-muted-foreground">STR · DEX · INT · LUK % 는 올스탯 % 줄도 더해서 셈</span>}
                {conds.length >= MAX_CONDS && !open && <span className="text-[11px] text-pretty text-muted-foreground">옵션을 누르면 다른 옵션으로 바꿈</span>}
              </div>
            </div>
          </div>
        );
      })}

      {sets.length < MAX_SETS && sets.every((s) => s.length > 0) && (
        <button
          type="button"
          data-add-set
          onClick={() => {
            onChange([...sets, []]);
            setPicking(null);
          }}
          className={cn("h-10 rounded-lg border border-dashed border-border text-[13px] font-bold outline-none focus-visible:ring-3 focus-visible:ring-focus", dashedHover)}
        >
          + 세트 추가 (또는)
        </button>
      )}
    </div>
  );
}
