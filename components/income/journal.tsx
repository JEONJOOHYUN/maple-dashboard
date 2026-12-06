"use client";

import { useId, useMemo, useRef, useState } from "react";
import { ChevronRight, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Digits } from "@/components/ui/digits";
import { Reveal } from "@/components/ui/reveal";
import { Spinner } from "@/components/ui/spinner";
import { addDays } from "@/lib/kst";
import { formatNumber, koreanUnits } from "@/lib/format";
import { dayHunt, huntWeeks, recordAt, weekOf, type DayPrices, type HuntDay } from "@/lib/income/calc";
import { heldOf, textOfMeso, type DayInput } from "@/lib/income/records";
import { cn } from "@/lib/utils";
import { dateOf, dayLabel, money, weekdayLetter, type Unit } from "./format";
import { PickCapture, nothingRead, useCapture } from "./capture";
import { MarkText, MesoField, NOT_READ, NOT_SAVED, OVER_HELD, Problem, ShardField, fromCapture, useSend, type Marks } from "./parts";

// One grid for the title, the weeks and the days, so the sums of the weeks and of the days end on one line.
const ROW = "grid grid-cols-[minmax(0,1fr)_auto_32px] items-center gap-3 sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_32px]";
const HEAD = "text-right text-xs font-semibold text-muted-foreground";
/** Weeks on show at first, and how many more each press of the button brings: a year of weeks is a long page. */
const WEEK_PAGE = 8;

/** "11월 12일 ~ 18일", or with both months when the week crosses one. */
function weekLabel(week: string, thisWeek: string): string {
  const end = addDays(week, 6);
  const span = `${dayLabel(week, false)} ~ ${week.slice(5, 7) === end.slice(5, 7) ? `${dateOf(end)}일` : dayLabel(end, false)}`;
  return week === thisWeek ? `이번 주 · ${span}` : span;
}

export function Journal({
  hunt,
  today,
  prices,
  unit,
  onSave,
  onRemove,
  more,
}: {
  hunt: readonly HuntDay[];
  today: string;
  /** The prices in force (calc.ts pricesInForce): today's record is corrected at these, as the record panel does. */
  prices: DayPrices;
  unit: Unit;
  /** A correction of a kept day: a past day keeps its own prices, today follows those in force (calc.ts keepsItsPrices). */
  onSave: (input: DayInput) => Promise<boolean>;
  onRemove: (day: string) => Promise<boolean>;
  /** Older records are not on the page yet: brings one more year (absent = everything is here). */
  more?: { busy: boolean; load: () => void };
}) {
  const weeks = useMemo(() => huntWeeks(hunt), [hunt]);
  const thisWeek = weekOf(today);
  // The newest week starts open; the others as the visitor left them.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const isOpen = (week: string, i: number) => toggled[week] ?? i === 0;
  const [editing, setEditing] = useState<string | null>(null);
  const [count, setCount] = useState(WEEK_PAGE);
  const hidden = weeks.length > count;
  const title = useRef<HTMLHeadingElement>(null);
  // A removed day takes its row away, and the pressed button was off while it worked: the focus is on the page by
  // then, and the list's title takes it.
  const remove = async (day: string) => {
    const ok = await onRemove(day);
    if (ok && document.activeElement === document.body) title.current?.focus();
    return ok;
  };

  return (
    <section className="min-w-0 tile px-5 pt-2 pb-3">
      <div className={cn(ROW, "min-h-11")}>
        <h2 ref={title} tabIndex={-1} className="text-[15px] font-bold">
          기록 · 게임 주 (목 ~ 수)
        </h2>
        <span className={cn(HEAD, "max-sm:hidden")}>메소</span>
        <span className={cn(HEAD, "max-sm:hidden")}>조각</span>
        <span className={HEAD}>사냥 수익</span>
        <span />
      </div>
      {weeks.length === 0 && <p className="border-t border-border py-6 text-center text-[13px] text-muted-foreground">아직 기록 없음</p>}
      {weeks.slice(0, count).map((w, i) => {
        const open = isOpen(w.week, i);
        return (
          <div key={w.week} className="border-t border-border">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setToggled((t) => ({ ...t, [w.week]: !open }))}
              className={cn(ROW, "press-static -mx-2 min-h-12 w-[calc(100%+16px)] rounded-[10px] px-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-focus")}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <ChevronRight className={cn("size-4 shrink-0 transition-[rotate] duration-200 ease-out", open && "rotate-90")} aria-hidden="true" />
                <span className="truncate font-semibold">{weekLabel(w.week, thisWeek)}</span>
                <span className="shrink-0 text-xs text-muted-foreground max-sm:hidden">{w.days.length}일</span>
              </span>
              <span className="max-sm:hidden" />
              <span className="max-sm:hidden" />
              <span className="text-right font-num text-[15px] whitespace-nowrap">{money(w.total, unit)}</span>
              <span />
            </button>
            <Reveal open={open} className="pb-2">
              {open &&
                w.days.map((d) => (
                  <DayRow key={d.day} d={d} today={today} prices={prices} unit={unit} editing={editing === d.day} onEdit={(on) => setEditing(on ? d.day : null)} onSave={onSave} onRemove={remove} />
                ))}
            </Reveal>
          </div>
        );
      })}
      {(hidden || more) && (
        <div className="flex justify-center border-t border-border pt-3">
          {/* The weeks already here first; then the years that are not on the page yet. */}
          <Button variant="outline" disabled={!hidden && more?.busy} onClick={() => (setCount((n) => n + WEEK_PAGE), !hidden && more?.load())}>
            {!hidden && more?.busy ? <Spinner /> : "이전 기록 더 보기"}
          </Button>
        </div>
      )}
    </section>
  );
}

function DayRow({ d, today, prices, unit, editing, onEdit, onSave, onRemove }: { d: HuntDay; today: string; prices: DayPrices; unit: Unit; editing: boolean; onEdit: (on: boolean) => void; onSave: (input: DayInput) => Promise<boolean>; onRemove: (day: string) => Promise<boolean> }) {
  return (
    <>
      <div className={cn(ROW, "-mx-2 min-h-10 rounded-[10px] px-2", editing ? "bg-primary/14 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--primary)_60%,transparent)]" : "hover:bg-muted")}>
        <span className="pl-[26px] text-sm whitespace-nowrap">{`${dateOf(d.day)}일(${weekdayLetter(d.day)})`}</span>
        <span className="text-right font-num text-sm text-muted-foreground max-sm:hidden">
          <Digits>{koreanUnits(d.meso)}</Digits>
        </span>
        <span className="text-right font-num text-sm text-muted-foreground max-sm:hidden">
          <Digits>{`${formatNumber(d.shards)}개`}</Digits>
        </span>
        <span className="text-right font-num text-sm whitespace-nowrap">{money(dayHunt(d), unit)}</span>
        <button
          type="button"
          aria-label={`${dayLabel(d.day, false)} 기록 고치기`}
          aria-expanded={editing}
          onClick={() => onEdit(!editing)}
          className={cn("grid size-8 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-card hover:text-foreground focus-visible:ring-3 focus-visible:ring-focus", editing && "bg-card text-foreground")}
        >
          <Pencil className="size-[15px]" aria-hidden="true" />
        </button>
      </div>
      <Reveal open={editing}>{editing && <DayEdit d={d} today={today} prices={prices} unit={unit} onClose={() => onEdit(false)} onSave={onSave} onRemove={onRemove} />}</Reveal>
    </>
  );
}

// A phone gives the meso field the whole row (a number pasted whole is eleven digits wide), the other two share the next.
const CELL = "flex min-w-0 flex-col gap-1.5 text-xs font-semibold text-muted-foreground";

/** Opens right under its row: what was held changes; a past day keeps its own prices, today follows those in force. */
function DayEdit({ d, today, prices, unit, onClose, onSave, onRemove }: { d: HuntDay; today: string; prices: DayPrices; unit: Unit; onClose: () => void; onSave: (input: DayInput) => Promise<boolean>; onRemove: (day: string) => Promise<boolean> }) {
  const [mesoText, setMesoText] = useState(() => textOfMeso(d.meso));
  const [shardText, setShardText] = useState(() => String(d.shards));
  // A capture read again fills both fields; while this row is open a pasted picture comes here too.
  const [marks, setMarks] = useState<Marks>({});
  const { shot, take } = useCapture((read) => {
    const next = fromCapture(read, { meso: mesoText, shards: shardText });
    setMesoText(next.fields.meso);
    setShardText(next.fields.shards);
    setMarks(next.marks);
  });
  const { busy, failed, send } = useSend<"save" | "remove">();
  // Taking a day out cannot be undone: the button asks once more.
  const [sure, setSure] = useState(false);
  const { meso, shards, over, overMeso, overShards } = heldOf(mesoText, shardText);
  // The day at the prices it will be kept with (calc.ts recordAt, as the record panel previews and saves it).
  const { prices: use, money: total } = recordAt(d.day, today, { meso, shards }, d, prices);
  // Today corrected after a price change saves the same numbers at the new prices.
  const same = meso === d.meso && shards === d.shards && use.shardPrice === d.shardPrice && use.fee === d.fee && use.wonPerEok === d.wonPerEok;
  const [mesoId, shardsId, overId] = [useId(), useId(), useId()];
  const run = async (what: "save" | "remove") => {
    // Over a limit, "저장" stays on and takes the focus to the field to fix (a11y audit 2026-12-05 #5).
    if (what === "save" && over) return document.getElementById(overMeso ? mesoId : shardsId)?.focus();
    if (await send(() => (what === "save" ? onSave({ day: d.day, meso, shards }) : onRemove(d.day)), what)) onClose();
  };
  return (
    <div role="group" aria-label={`${dayLabel(d.day, false)} 기록 고치기`} className="mt-1 mb-2 flex flex-col gap-3.5 rounded-xl bg-muted px-4 py-3.5 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--primary)_35%,transparent)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted-foreground">{dayLabel(d.day)} 고치기</span>
        <PickCapture onPick={take} size="sm">
          캡처로 다시 읽기
        </PickCapture>
      </div>
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
        <label className={cn(CELL, "max-sm:col-span-2")}>
          <span>
            메소
            <MarkText mark={marks.meso} />
          </span>
          <MesoField id={mesoId} value={mesoText} onChange={(text) => (setMesoText(text), setMarks((m) => ({ ...m, meso: undefined })))} mark={marks.meso} invalid={overMeso} describedBy={overMeso ? overId : undefined} />
        </label>
        <label className={CELL}>
          <span>
            조각
            <MarkText mark={marks.shards} />
          </span>
          <ShardField id={shardsId} value={shardText} onChange={(text) => (setShardText(text), setMarks((m) => ({ ...m, shards: undefined })))} mark={marks.shards} invalid={overShards} describedBy={overShards ? overId : undefined} />
        </label>
        <div className={CELL}>
          사냥 수익
          <span className="flex h-11 items-center font-num text-[22px] whitespace-nowrap text-primary-text">{money(total, unit)}</span>
        </div>
      </div>
      {nothingRead(shot) && <Problem>{NOT_READ}</Problem>}
      {over && <Problem id={overId}>{OVER_HELD}</Problem>}
      {failed && <Problem>{NOT_SAVED}</Problem>}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => (sure ? run("remove") : setSure(true))}
          onBlur={() => setSure(false)}
          className="h-8 rounded-lg px-1 text-[13px] font-semibold whitespace-nowrap text-destructive outline-none focus-visible:ring-3 focus-visible:ring-focus disabled:opacity-50"
        >
          {busy === "remove" ? <Spinner /> : sure ? "한 번 더 누르면 이 날 지우기" : "이 날 지우기"}
        </button>
        <div className="flex gap-1.5">
          <Button variant="outline" disabled={busy !== null} onClick={onClose}>
            취소
          </Button>
          <Button className="min-w-14 font-bold" disabled={busy !== null || same} onClick={() => run("save")}>
            {busy === "save" ? <Spinner /> : "저장"}
          </Button>
        </div>
      </div>
    </div>
  );
}
