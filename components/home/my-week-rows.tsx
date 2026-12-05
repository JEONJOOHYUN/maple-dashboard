// The lines of the home page's "이번 주 내 메이플" tile: a visitor's made-up ones (my-week.tsx) and a member's own
// (my-week-lines.tsx) are drawn by the same parts, so a sign-in changes the numbers and nothing else.
// No "use client": the server tile (visitor) and the client lines (member) both import this.
import type { ReactNode } from "react";
import { IntentLink } from "@/components/intent-link";
import type { HomeworkLeft } from "@/lib/homework/model";
import { cn } from "@/lib/utils";

/** The tab row and the lines under it share one column, on the left of the boss picture. */
export const TABS_BOX = "relative flex w-[58%] max-w-[260px] min-w-[200px] flex-col gap-2";
export const TABLIST = "grid grid-cols-2 gap-1 rounded-[10px] bg-black/30 p-1 ring-1 ring-white/10 ring-inset";
export const TAB = "press-static h-8 rounded-[7px] text-xs font-semibold transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-focus";
const LIST = "flex flex-col gap-1.5";
const ROW = "flex items-baseline justify-between gap-3 rounded-[10px] px-3 py-2 ring-1 ring-inset";
// See-through enough for the boss picture to show behind (user, 2026-12-05 "박스들 약간 투명하게"); the tile's dark
// fade from the left keeps the words readable.
const ROW_PLAIN = "bg-black/30 ring-white/10";
/** A line with something still to do stands out. */
const ROW_LEAD = "bg-primary/15 ring-primary/50";
const LABEL = "text-xs font-semibold whitespace-nowrap";
const NUM = "font-num text-xl leading-none";
const UNIT = "ml-1 text-xs text-muted-foreground";
/** A member's lines are links: what a pointer or the keyboard adds to a line. */
const LINK = "outline-none focus-visible:ring-3 focus-visible:ring-focus";

export type Line = { label: string; value: ReactNode; lead?: boolean; href?: string };

/** One line; with `href` it is a link to that page (a member's). */
function Row({ label, value, lead = false, href }: Line) {
  const tone = cn(ROW, lead ? ROW_LEAD : ROW_PLAIN);
  const inner = (
    <>
      <span className={cn(LABEL, lead ? "text-primary-text" : "text-muted-foreground")}>{label}</span>
      <span className="whitespace-nowrap">{value}</span>
    </>
  );
  return (
    <li>
      {href ? (
        <IntentLink href={href} className={cn(tone, LINK, lead ? "hover:bg-primary/25" : "hover:bg-black/45")}>
          {inner}
        </IntentLink>
      ) : (
        <div className={tone}>{inner}</div>
      )}
    </li>
  );
}

export function Lines({ lines }: { lines: Line[] }) {
  return (
    <ul className={LIST}>
      {lines.map((l) => (
        <Row key={l.label} {...l} />
      ))}
    </ul>
  );
}

/** A number and its unit, as every line writes it. */
export const amount = (value: string, unit = "", lead = false) => (
  <>
    <b className={cn(NUM, lead && "text-primary-text")}>{value}</b>
    {unit && <span className={UNIT}>{unit}</span>}
  </>
);

const HOMEWORK = [
  { key: "today", label: "일일 숙제", unit: "개 남음", done: "다 함" },
  { key: "week", label: "주간 숙제", unit: "개 남음", done: "다 함" },
  { key: "bosses", label: "주간 보스", unit: "마리 남음", done: "다 잡음" },
] as const;

const quiet = (text: string) => <span className="text-xs font-semibold text-muted-foreground">{text}</span>;

/**
 * The three homework lines, as the homework page counts them at its top (lib/homework/model.ts homeworkLeft). While
 * NEXON has not filled today's dailies, the daily line says so in place of a number that is not real yet.
 */
export const homeworkLines = (left: HomeworkLeft, href?: string): Line[] =>
  HOMEWORK.map(({ key, label, unit, done }) =>
    key === "today" && left.behind
      ? { label, value: quiet("넥슨 갱신 전"), href }
      : left[key] > 0
        ? { label, value: amount(String(left[key]), unit, true), lead: true, href }
        : { label, value: quiet(done), href }
  );
