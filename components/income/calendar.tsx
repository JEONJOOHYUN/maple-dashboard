"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Segment } from "@/components/ev/ui";
import { Step, WEEKDAYS, addMonths } from "@/components/ui/calendar-step";
import { Digits } from "@/components/ui/digits";
import { useDayKeys } from "@/components/ui/roving";
import { NO_PARTS, bestDays, bossOf, cumulative, huntOf, monthCells, monthLast, monthOf, totalOf, yearMonths, yearOf, type HuntDay, type Money, type Parts, type View } from "@/lib/income/calc";
import { useStored } from "@/lib/use-stored";
import { cn } from "@/lib/utils";
// Static imports: each address carries a content hash (see nav-icon.tsx).
import bossArt from "@/public/icons/revenue.svg";
import mesoArt from "@/public/income/meso.png";
import shardArt from "@/public/income/shard.png";
import lootArt from "@/public/revenue/items/chaos-box.png";
import { dateOf, dayLabel, eok, eokLine, eokTiny, money, short, type Unit } from "./format";

const VIEWS: { id: View; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "hunt", label: "사냥" },
  { id: "boss", label: "보스" },
];
const MODES: { id: "month" | "year"; label: string }[] = [
  { id: "month", label: "월" },
  { id: "year", label: "년" },
];
const SPANS = [
  { id: "10", label: "10일" },
  { id: "30", label: "30일" },
  { id: "90", label: "90일" },
  { id: "365", label: "1년" },
];

/**
 * The four things a day is made of, in the order every list shows them. Each has a picture (the game's own for the
 * pieces, the coin and a reward box; our boss-revenue picture for the crystals' meso) and a colour for where a
 * picture cannot go: the bars of a year.
 */
type Side = "hunt" | "boss";
const LINES: { key: keyof Parts; name: string; tone: string; art: string; side: Side }[] = [
  { key: "shard", name: "조각", tone: "bg-income-shard", art: shardArt.src, side: "hunt" },
  { key: "meso", name: "사냥 메소", tone: "bg-primary", art: mesoArt.src, side: "hunt" },
  { key: "loot", name: "전리품", tone: "bg-income-loot", art: lootArt.src, side: "boss" },
  { key: "boss", name: "보스 메소", tone: "bg-income-boss", art: bossArt.src, side: "boss" },
];
const SIDES: Side[] = ["hunt", "boss"];
const shows = (side: Side, view: View) => view === "all" || view === side;
/** A month without a record says so by having no bar: the line of its sum stays, empty (a space that keeps its height). */
const NO_SUM = String.fromCharCode(160);
/** The colour of a sum says which view it is of: everything, hunting, bosses. */
const SUM_TONE: Record<View, string> = { all: "text-foreground", hunt: "text-primary-text", boss: "text-income-boss" };
const BAR_PX = 96;

type Line = (typeof LINES)[number];
/** A line's mark: its picture, or its colour as a dot where the page shows colours (a year's bars). */
const Sign = ({ line, dot, className }: { line: Line; dot?: boolean; className?: string }) =>
  dot ? (
    <i className={cn("inline-block size-1.5 shrink-0 rounded-full", line.tone)} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- a picture a few pixels wide, shown as it is
    <img src={line.art} alt="" className={cn("size-3.5 shrink-0 object-contain", className)} />
  );
/** A line's name with its mark: the legend, and the phone's panel of the chosen day. */
const Named = ({ line, dot }: { line: Line; dot?: boolean }) => (
  <span className="inline-flex items-center gap-1.5">
    <Sign line={line} dot={dot} />
    {line.name}
  </span>
);

export function Calendar({
  table,
  hunt,
  today,
  first,
  unit,
  onShow,
}: {
  table: ReadonlyMap<string, Parts>;
  hunt: readonly HuntDay[];
  today: string;
  /** The earliest day that has anything: the calendar goes back to its month. */
  first: string | null;
  unit: Unit;
  /** The year on show changed: its days are loaded when they are not here yet. */
  onShow: (year: number) => void;
}) {
  const [view, setView] = useStored<View>("income:view", "all");
  const [mode, setMode] = useStored<"month" | "year">("income:cal", "month");
  const [span, setSpan] = useStored<string>("income:span", "30");
  const last = monthOf(today);
  const firstMonth = first && monthOf(first) < last ? monthOf(first) : last;
  const [ym, setYm] = useState(last);
  const [sel, setSel] = useState(today);
  const [year, mon] = ym.split("-").map(Number);
  useEffect(() => onShow(year), [year, onShow]);

  const canBack = mode === "month" ? ym > firstMonth : year > yearOf(firstMonth);
  const canNext = mode === "month" ? ym < last : year < yearOf(last);
  const move = (n: number) => {
    const next = addMonths(ym, n * (mode === "month" ? 1 : 12));
    setYm(next < firstMonth ? firstMonth : next > last ? last : next);
  };

  const cells = useMemo(() => monthCells(ym), [ym]);
  const months = useMemo(() => yearMonths(table, year), [table, year]);
  // The calendar itself is in 메소 (written in 억) whichever unit the page is in: cells, bars and the sums under them.
  // One scale for every bar on screen, so hunting and bosses compare honestly.
  const peak = Math.max(1, ...months.map((m) => (m.parts ? Math.max(shows("hunt", view) ? huntOf(m.parts).meso : 0, shows("boss", view) ? bossOf(m.parts).meso : 0) : 0)));
  const px = (v: number) => (v > 0 ? Math.max(2, Math.round((v / peak) * BAR_PX)) : 0);

  const scope = mode === "month" ? { from: `${ym}-01`, to: monthLast(ym) } : { from: `${year}-01-01`, to: `${year}-12-31` };
  const best = useMemo(() => bestDays(table, view, scope.from, scope.to, unit), [table, view, scope.from, scope.to, unit]);
  const lines = LINES.filter((l) => shows(l.side, view));
  const picked = table.get(sel) ?? NO_PARTS;
  const pickedTotal = totalOf(picked, view);

  const points = useMemo(() => cumulative(hunt, today, Number(span), unit), [hunt, today, span, unit]);
  const top = points.at(-1)?.value ?? 0;
  const path = useMemo(() => points.map((p, i) => `${i ? "L" : "M"}${((i / Math.max(1, points.length - 1)) * 600).toFixed(1)} ${(116 - (top ? p.value / top : 0) * 104).toFixed(1)}`).join(" "), [points, top]);

  /** What a day is made of in the view on show, as names and numbers (a part with nothing is 0). */
  const detail = (p: Parts): [string, string][] => {
    const part = (m: Money) => short(m, unit);
    if (view === "hunt") return [["메소", part(p.meso)], ["조각", part(p.shard)]];
    if (view === "boss") return [["보스 메소", part(p.boss)], ["전리품", part(p.loot)]];
    return [["사냥", part(huntOf(p))], ["보스", part(bossOf(p))]];
  };

  // Side by side only where a cell is wide enough for its numbers (67px there, "999.9억" beside a picture): narrower, the cards go under.
  return (
    <div className="grid items-stretch gap-2 min-[1200px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <section className="flex min-w-0 flex-col gap-3 tile p-[18px]">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex items-center gap-2">
            <Step label={mode === "month" ? "이전 달" : "이전 해"} disabled={!canBack} onClick={() => move(-1)}>
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Step>
            {/* One width for every month and centred in it: the next button stays under the pointer while stepping. */}
            <h2 className="min-w-[7.5rem] text-center font-num text-[15px] font-bold whitespace-nowrap">
              <Digits>{mode === "month" ? `${year}년 ${mon}월` : `${year}년`}</Digits>
            </h2>
            <Step label={mode === "month" ? "다음 달" : "다음 해"} disabled={!canNext} onClick={() => move(1)}>
              <ChevronRight className="size-4" aria-hidden="true" />
            </Step>
          </div>
          <div className="flex flex-wrap gap-2">
            <Segment label="보여 줄 수익" value={view} onChange={setView} options={VIEWS} className="w-[168px]" />
            <Segment label="달력 단위" value={mode} onChange={setMode} options={MODES} className="w-[112px]" />
          </div>
        </div>

        {mode === "month" ? (
          <>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground">
              {WEEKDAYS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <MonthGrid ym={ym} cells={cells} table={table} view={view} unit={unit} sel={sel} today={today} onPick={setSel} />
            {/* A phone's cell holds the sum only: what the chosen day is made of goes under the calendar. */}
            <div className="grid grid-cols-2 gap-2 rounded-[10px] bg-muted px-3 py-2.5 text-xs sm:hidden">
              <span className="col-span-2 text-[13px] font-bold">
                {dayLabel(sel)}
                {pickedTotal[unit] > 0 && ` · ${money(pickedTotal, unit)}`}
              </span>
              {lines.map((l) => (
                <span key={l.key} className="flex min-w-0 flex-col gap-0.5 text-muted-foreground">
                  <Named line={l} />
                  <b className="font-num text-[13px] whitespace-nowrap text-foreground">{money(picked[l.key], unit)}</b>
                </span>
              ))}
            </div>
          </>
        ) : (
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
            {months.map(({ month, parts }, i) => {
              const inside = month >= firstMonth && month <= last;
              const total = parts ? totalOf(parts, view) : null;
              return (
                <button
                  key={month}
                  type="button"
                  disabled={!inside}
                  onClick={() => (setYm(month), setMode("month"))}
                  className={cn(
                    "press-static flex flex-col items-center gap-1 rounded-[10px] px-0.5 py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-focus",
                    inside ? "hover:bg-muted" : "opacity-50",
                    month === last && "bg-muted"
                  )}
                >
                  <span className="flex items-end gap-[3px]" style={{ height: BAR_PX }}>
                    {parts &&
                      SIDES.filter((side) => shows(side, view)).map((side) => (
                        <span key={side} className="flex w-3 flex-col justify-end overflow-hidden rounded-t-[3px]">
                          {LINES.filter((l) => l.side === side && parts[l.key].meso > 0).map((l) => (
                            <span key={l.key} className={cn("block w-3", l.tone)} style={{ height: px(parts[l.key].meso) }} />
                          ))}
                        </span>
                      ))}
                  </span>
                  <span className="text-xs font-semibold">{i + 1}월</span>
                  <span className={cn("font-num text-[11px] whitespace-nowrap", !total && "text-muted-foreground")}>{total && total.meso > 0 ? eok(total.meso) : NO_SUM}</span>
                </button>
              );
            })}
          </div>
        )}
        <span className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs text-muted-foreground">
          {lines.map((l) => (
            <Named key={l.key} line={l} dot={mode === "year"} />
          ))}
        </span>
      </section>

      <div className="flex min-w-0 flex-col gap-2">
        <section className="flex min-w-0 flex-col gap-1 tile p-[18px]">
          <h2 className="pb-1.5 text-[15px] font-bold">많이 번 날{view === "hunt" ? " · 사냥" : view === "boss" ? " · 보스" : ""}</h2>
          {best.length === 0 && <p className="border-t border-border pt-4 text-[13px] text-muted-foreground">기록 없음</p>}
          {best.map((b) => ({ ...b, pairs: detail(b.parts) })).map((b) => (
            <div key={b.day} className="flex min-h-10 items-center gap-2.5 border-t border-border">
              <span className="w-11 shrink-0 font-num text-[13px] text-muted-foreground">
                <Digits>{`${Number(b.day.slice(5, 7))}/${dateOf(b.day)}`}</Digits>
              </span>
              {/* Room between the two, no dot: each begins with its name. */}
              <span className="flex min-w-0 flex-1 gap-3 overflow-hidden text-[13px] whitespace-nowrap text-muted-foreground" data-tip={b.pairs.map((pair) => pair.join(" ")).join(" · ")}>
                {b.pairs.map(([name, value]) => (
                  <span key={name}>
                    {name} {value}
                  </span>
                ))}
              </span>
              <span className="font-num text-sm whitespace-nowrap">{money(b.total, unit)}</span>
            </div>
          ))}
        </section>
        <section className="flex min-w-0 flex-1 flex-col gap-2.5 tile p-[18px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-bold">누적 사냥 수익</h2>
            <Segment label="기간" value={span} onChange={setSpan} options={SPANS} className="w-[208px]" />
          </div>
          {top > 0 ? (
            <svg viewBox="0 0 600 120" width="100%" preserveAspectRatio="none" role="img" aria-label={`최근 ${SPANS.find((s) => s.id === span)?.label} 누적 사냥 수익 ${money({ meso: top, won: top }, unit)}`} className="block min-h-[120px] flex-1">
              <path d={`${path} L600 120 L0 120 Z`} className="fill-primary/15" />
              <path d={path} fill="none" className="stroke-primary" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
          ) : (
            <p className="grid min-h-[120px] flex-1 place-items-center text-[13px] text-muted-foreground">기록 없음</p>
          )}
          <div className="flex justify-between text-[11px] text-muted-foreground">
            <span>{dayLabel(points[0].day, false)}</span>
            <span>{dayLabel(today, false)}</span>
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * The days of a month. A component of its own, with the keys of the days in it: moving focus from day to day redraws
 * these cells and not the cards beside the calendar.
 */
function MonthGrid({ ym, cells, table, view, unit, sel, today, onPick }: { ym: string; cells: (string | null)[]; table: ReadonlyMap<string, Parts>; view: View; unit: Unit; sel: string; today: string; onPick: (day: string) => void }) {
  // The days are one stop for Tab and the arrows move among them. The stop: the day focus is on, else the chosen
  // day, else today, else the 1st.
  const keys = useDayKeys();
  const stop = [keys.at, sel, today].find((d) => monthOf(d) === ym) ?? `${ym}-01`;
  return (
    // Every cell counts for the arrows, the empty ones before the 1st too: a day's column is its weekday.
    <div {...keys.props} className="grid grid-cols-7 gap-1">
      {cells.map((day, i) => {
        if (!day) return <span key={i} />;
        const parts = table.get(day) ?? NO_PARTS;
        const total = totalOf(parts, view);
        const has = total.meso > 0;
        return (
          <button
            key={day}
            type="button"
            data-cell={day}
            aria-pressed={day === sel}
            tabIndex={day === stop ? 0 : -1}
            aria-label={`${dayLabel(day)} ${has ? money(total, unit) : "기록 없음"}`}
            onClick={() => onPick(day)}
            className={cn(
              "press-static flex h-[50px] min-w-0 flex-col justify-between rounded-[10px] p-[5px] text-left outline-none focus-visible:ring-3 focus-visible:ring-focus sm:h-[100px] sm:px-1.5 sm:py-1.5",
              has ? "bg-muted" : "shadow-[inset_0_0_0_1px_var(--border)]",
              (day > today || !has) && "text-muted-foreground",
              day === sel ? "shadow-[inset_0_0_0_2px_var(--foreground)]" : day === today ? "shadow-[inset_0_0_0_2px_var(--primary)]" : "hover:shadow-[inset_0_0_0_1px_var(--input)]"
            )}
          >
            {/* The date on a line of its own, grey: beside the sum the two numbers read as one, and a cell is too
                narrow for both. Every number of the cell then ends on one line at the right. */}
            <span className="flex min-w-0 flex-col items-start gap-[3px] sm:items-stretch sm:gap-px">
              <span className={cn("text-[11px] leading-[13px] font-semibold", has && "text-muted-foreground")}>{dateOf(day)}</span>
              {has && (
                <>
                  <span className={cn("overflow-hidden text-right font-num text-xs leading-[15px] whitespace-nowrap max-sm:hidden", SUM_TONE[view])}>{eok(total.meso)}</span>
                  <span className={cn("font-num text-[10px] whitespace-nowrap sm:hidden", SUM_TONE[view])}>{eokTiny(total.meso)}</span>
                </>
              )}
            </span>
            {/* Each line keeps its place whatever the view: a line that is not shown leaves its room. */}
            <span className="flex flex-col gap-0.5 max-sm:hidden">
              {LINES.map((l) =>
                shows(l.side, view) && parts[l.key].meso > 0 ? (
                  <span key={l.key} className="flex h-3 items-center justify-between gap-1 overflow-hidden font-num text-[10.5px] leading-3 whitespace-nowrap">
                    <Sign line={l} className="size-3" />
                    {eokLine(parts[l.key].meso)}
                  </span>
                ) : (
                  <span key={l.key} className="h-3" />
                )
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
