"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Step, WEEKDAYS, addMonths } from "@/components/ui/calendar-step";
import { Digits } from "@/components/ui/digits";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDayKeys } from "@/components/ui/roving";
import { monthCells } from "@/lib/days";
import { addDays } from "@/lib/kst";
import { monthOf, yearOf } from "@/lib/income/calc";
import { cn } from "@/lib/utils";
import { dateOf, dayLabel } from "./format";

/** The days asked for most: the record of a day is usually made that day or the morning after. */
const NEAR = [
  { name: "오늘", back: 0 },
  { name: "어제", back: 1 },
  { name: "그제", back: 2 },
];

/**
 * "다른 날짜": the site's own small calendar in place of the browser's. Weeks start on Sunday; a day that has a
 * record carries a dot, today a ring; days before `first` and after `today` cannot be picked.
 */
export function DayPicker({
  day,
  first,
  today,
  has,
  onPick,
  onMonth,
}: {
  day: string;
  first: string;
  today: string;
  /** The day has a record kept. */
  has: (day: string) => boolean;
  onPick: (day: string) => void;
  /** A month of this year is on show: its records are brought when they are not here (the dots need them). */
  onMonth: (year: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(monthOf(day));
  // Opened on the month of the day being recorded, wherever it was left.
  const toggle = (next: boolean) => {
    if (next) setMonth(monthOf(day));
    setOpen(next);
  };
  const show = (next: string) => {
    setMonth(next);
    onMonth(yearOf(`${next}-01`));
  };
  const pick = (d: string) => {
    onPick(d);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger render={<Button variant="outline" />}>다른 날짜</PopoverTrigger>
      <PopoverContent align="end" aria-label="기록할 날짜" className="w-[292px] gap-3 p-3.5">
        <Days day={day} first={first} today={today} has={has} month={month} show={show} pick={pick} />
      </PopoverContent>
    </Popover>
  );
}

/**
 * What the popover holds. A component of its own: the popover's content is not there while it is closed, so the
 * month is not worked out on every key typed into the fields beside the button.
 */
function Days({ day, first, today, has, month, show, pick }: { day: string; first: string; today: string; has: (day: string) => boolean; month: string; show: (month: string) => void; pick: (day: string) => void }) {
  const cells = monthCells(month);
  const allowed = (d: string | null) => d !== null && d >= first && d <= today;
  // The days are one stop for Tab and the arrows move among them. The stop: the day focus is on, else the day being
  // recorded, else today, else the first day that can be picked.
  const keys = useDayKeys();
  const stop = [keys.at, day, today].find((d) => monthOf(d) === month && allowed(d)) ?? cells.find(allowed);

  return (
    <>
      <div className="flex gap-1.5">
        {NEAR.map(({ name, back }) => {
          const d = addDays(today, -back);
          return (
            <Button key={name} variant="outline" size="sm" aria-pressed={d === day} disabled={d < first} onClick={() => pick(d)} className={cn("rounded-full", d === day && "border-primary")}>
              {name}
            </Button>
          );
        })}
      </div>
      <div className="flex items-center justify-between">
        <Step label="이전 달" disabled={month <= monthOf(first)} onClick={() => show(addMonths(month, -1))}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Step>
        <b className="font-num text-sm whitespace-nowrap">
          <Digits>{`${Number(month.slice(0, 4))}년 ${Number(month.slice(5))}월`}</Digits>
        </b>
        <Step label="다음 달" disabled={month >= monthOf(today)} onClick={() => show(addMonths(month, 1))}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Step>
      </div>
      {/* Every cell counts for the arrows, so a day's column is its weekday (the names fill a row of their own). */}
      <div {...keys.props} className="grid grid-cols-7 gap-[3px]">
        {WEEKDAYS.map((w) => (
          <span key={w} className="text-center text-[11px] text-muted-foreground">
            {w}
          </span>
        ))}
        {cells.map((d, i) =>
          d === null ? (
            <span key={`blank-${i}`} />
          ) : (
            <button
              key={d}
              type="button"
              data-cell={d}
              disabled={!allowed(d)}
              tabIndex={d === stop ? 0 : -1}
              aria-pressed={d === day}
              aria-label={`${dayLabel(d)}${has(d) ? " · 기록 있음" : ""}`}
              onClick={() => pick(d)}
              className={cn(
                "press-static flex h-[34px] flex-col items-center justify-center gap-0.5 rounded-[9px] text-[13px] font-semibold outline-none focus-visible:ring-3 focus-visible:ring-focus disabled:text-muted-foreground/60",
                d === day ? "bg-primary text-primary-foreground" : has(d) ? "bg-muted hover:bg-input" : "enabled:hover:bg-muted",
                d === today && d !== day && "shadow-[inset_0_0_0_2px_var(--primary)]"
              )}
            >
              {dateOf(d)}
              {has(d) && <i className={cn("size-1 rounded-full", d === day ? "bg-primary-foreground" : "bg-primary")} />}
            </button>
          )
        )}
      </div>
      <div className="flex gap-3 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <i className="size-1 rounded-full bg-primary" />
          기록 있는 날
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-2.5 rounded-[4px] shadow-[inset_0_0_0_2px_var(--primary)]" />
          오늘
        </span>
      </div>
    </>
  );
}
