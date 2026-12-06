// A result made from a past day's data: NEXON was under maintenance, so yesterday's was used (lib/nexon/api.ts
// liveOrYesterday). The date itself is shown rather than "어제": the page may be read after midnight.
import { monthDay } from "../days.ts";

// "2026-11-19" (or a time starting with it) → "11/19": the site's one copy, still importable from here.
export { monthDay };

/** "2026-11-19" → "11/19 데이터 · 넥슨 점검 중". */
export function asOfLabel(asOf: string): string {
  return `${monthDay(asOf)} 데이터 · 넥슨 점검 중`;
}
