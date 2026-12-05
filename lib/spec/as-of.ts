// A result made from a past day's data: NEXON was under maintenance, so yesterday's was used (lib/nexon/api.ts
// liveOrYesterday). The date itself is shown rather than "어제": the page may be read after midnight.

/** "2026-11-19" (or a time starting with it) → "11/19". */
export const monthDay = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/** "2026-11-19" → "11/19 데이터 · 넥슨 점검 중". */
export function asOfLabel(asOf: string): string {
  return `${monthDay(asOf)} 데이터 · 넥슨 점검 중`;
}
