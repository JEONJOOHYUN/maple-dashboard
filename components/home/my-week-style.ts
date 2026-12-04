// The lines of the home page's "이번 주 내 메이플" tile: a visitor's made-up ones (my-week.tsx) and a member's own
// (my-week-lines.tsx) are drawn the same, so a sign-in changes the numbers and nothing else.
export const LIST = "relative flex w-[58%] max-w-[260px] min-w-[200px] flex-col gap-1.5";
export const ROW = "flex items-baseline justify-between gap-3 rounded-[10px] px-3 py-2 ring-1 ring-inset";
export const ROW_PLAIN = "bg-black/45 ring-white/10";
/** The first line (homework) stands out. */
export const ROW_LEAD = "bg-primary/20 ring-primary/50";
export const LABEL = "text-xs font-semibold whitespace-nowrap";
export const NUM = "font-num text-xl leading-none";
export const UNIT = "ml-1 text-xs text-muted-foreground";
