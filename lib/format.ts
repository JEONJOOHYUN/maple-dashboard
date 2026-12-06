export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString("ko-KR");
}

/** `n` rounded to `digits` decimal places (half up, as Math.round): roundTo(0.123456, 4) → 0.1235. */
export function roundTo(n: number, digits: number): number {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}

const UNITS = ["", "만", "억", "조", "경", "해"] as const;

/**
 * Korean numbers change unit every 10,000 (만 · 억 · 조 · 경 · 해), so no unit shows more than four digits:
 * 21,510,700,000,000 → "21조 5,107억", 38,136 → "3만 8,136", 9,999 → "9,999".
 * `keep` = how many of the largest units stay (the rest is rounded away); Infinity keeps every unit.
 */
export function koreanUnits(value: number, keep = 2): string {
  if (!Number.isFinite(value)) return "—";
  const sign = value < 0 ? "-" : "";
  let n = Math.round(Math.abs(value));
  if (n < 10_000) return sign + n.toLocaleString("ko-KR");
  const top = (x: number) => Math.min(UNITS.length - 1, Math.floor(Math.log10(x) / 4 + 1e-9));
  let u = top(n);
  const lowest = Math.max(0, Number.isFinite(keep) ? u - keep + 1 : 0);
  if (lowest > 0) {
    const step = 10_000 ** lowest;
    n = Math.round(n / step) * step;
    u = top(n);
  }
  const parts: string[] = [];
  for (let i = u; i >= Math.max(lowest, 0); i--) {
    const group = i === u ? Math.floor(n / 10_000 ** i) : Math.floor(n / 10_000 ** i) % 10_000;
    if (group > 0) parts.push(group.toLocaleString("ko-KR") + UNITS[i]);
  }
  return sign + parts.join(" ");
}

/**
 * Meso label in Korean units (만 · 억 · 조 · 경 change every 10,000), the site's one short form:
 * under 1억 "6,341만", under 1조 "9.15억" / "5,062억", from 1조 "21조 5,107억".
 */
export function eok(meso: number): string {
  if (!Number.isFinite(meso)) return "—";
  if (meso === 0) return "0";
  const abs = Math.abs(meso);
  if (abs < 1e4) return formatNumber(meso);
  if (abs < 9999.5e4) return `${Math.round(meso / 1e4).toLocaleString("ko-KR")}만`;
  const e = meso / 1e8;
  if (abs < 999.995e8) return `${(Math.round(e * 100) / 100).toLocaleString("ko-KR")}억`;
  if (abs < 9999.5e8) return `${Math.round(e).toLocaleString("ko-KR")}억`;
  return koreanUnits(meso);
}

// 입력값 확인용으로 "5억 메소", "1조 2,345억 4,750만 메소"처럼 만 · 억 · 조 · 경 단위로 풀어 씁니다.
export function formatKoreanMeso(value: number, { spaced = false } = {}): string {
  const rounded = Math.round(value);
  if (rounded <= 0) return "0 메소";

  const text = koreanUnits(rounded, Infinity);
  return `${spaced ? text : text.split(" ").join("")} 메소`;
}
