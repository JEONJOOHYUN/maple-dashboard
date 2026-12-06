import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Segment } from "@/components/ev/segment";
import { Digits } from "@/components/ui/digits";
import { SoftButton } from "@/components/ui/soft-button";
import { WEEKDAYS, clampMonth, monthSteps } from "@/lib/days";
import { cn } from "@/lib/utils";

// What the site's calendars share (강화 기록 · 내 수익): weeks start on Sunday, months are stepped with one button.

export { WEEKDAYS } from "@/lib/days";

/** "2026-11" moved by `n` months. */
export const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const k = y * 12 + (m - 1) + n;
  return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`;
};

/**
 * The ‹ › of a calendar's title. Where it can go no further it is `aria-disabled`, not `disabled` (SoftButton): the
 * press that brings the last month would otherwise take keyboard focus away from the button under it.
 */
export function Step({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <SoftButton
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="relative flex size-8 items-center justify-center tile-sm outline-none after:absolute after:-inset-1 hover:bg-muted focus-visible:ring-3 focus-visible:ring-focus aria-disabled:pointer-events-none aria-disabled:opacity-50"
    >
      {children}
    </SoftButton>
  );
}

export type CalendarMode = "month" | "year";
const MODES: { id: CalendarMode; label: string }[] = [
  { id: "month", label: "월" },
  { id: "year", label: "년" },
];

/**
 * The head row both month calendars (강화 기록 · 내 수익) had a copy of: ‹ the month or the year › on the left, the
 * 월 · 년 switch on the right. A step stays inside `first` … `last` (months) and hands the new month to `onMonth`.
 * `titleClassName` = the title's width, one for (nearly) every month and centred in it so › stays under the pointer
 * while stepping; `extra` follows the date inside the title (a total), `aside` goes before the switch.
 */
export function MonthStepper({
  ym,
  mode,
  first,
  last,
  onMonth,
  onMode,
  titleClassName,
  extra,
  aside,
}: {
  ym: string;
  mode: CalendarMode;
  first: string;
  last: string;
  onMonth: (ym: string) => void;
  onMode: (mode: CalendarMode) => void;
  titleClassName?: string;
  extra?: ReactNode;
  aside?: ReactNode;
}) {
  const [year, mon] = ym.split("-").map(Number);
  const { canBack, canNext, step } = monthSteps(ym, mode, first, last);
  const move = (n: number) => onMonth(clampMonth(addMonths(ym, n * step), first, last));
  const modes = <Segment label="달력 단위" value={mode} onChange={onMode} options={MODES} className="w-[112px]" />;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex items-center gap-2">
        <Step label={mode === "month" ? "이전 달" : "이전 해"} disabled={!canBack} onClick={() => move(-1)}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Step>
        <h2 className={cn("text-center font-num text-[15px] font-bold whitespace-nowrap", titleClassName)}>
          <Digits>{mode === "month" ? `${year}년 ${mon}월` : `${year}년`}</Digits>
          {extra}
        </h2>
        <Step label={mode === "month" ? "다음 달" : "다음 해"} disabled={!canNext} onClick={() => move(1)}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Step>
      </div>
      {aside ? (
        <div className="flex flex-wrap gap-2">
          {aside}
          {modes}
        </div>
      ) : (
        modes
      )}
    </div>
  );
}

/** The 일 ~ 토 line over a month's cells, the same on every month calendar. */
export function WeekdayRow() {
  return (
    <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground">
      {WEEKDAYS.map((d) => (
        <span key={d}>{d}</span>
      ))}
    </div>
  );
}
