// The two pieces of a Sunday notice picture the home tile is drawn with (user 2026-12-06, mock-up "C 다듬기 2"): the sun
// and the "썬데이메이플!" logo, and the strip of ground at the bottom of the banner (snow and gifts in winter). NEXON draws
// the banner 876 px wide with these in the same place every week (checked on 2026-11-15 · 11-22 · 12-06, an autumn, a
// special and a winter one); the corner logo and the date bar under the banner are left out.
import { nexonUrl } from "../nexon/url.ts";
import type { SundayWeek } from "./history.ts";

export const ART_PARTS = {
  hero: { left: 140, top: 70, width: 596, height: 360 },
  ground: { left: 0, top: 385, width: 876, height: 122 },
} as const;

export type ArtPart = keyof typeof ART_PARTS;

export const isArtPart = (s: string | null): s is ArtPart => s === "hero" || s === "ground";

/** The piece in a picture `width` × `height` px (scaled when NEXON's width differs), or null when it does not fit. */
export function artRect(part: ArtPart, width: number, height: number) {
  const k = width / 876;
  const r = ART_PARTS[part];
  const rect = { left: Math.round(r.left * k), top: Math.round(r.top * k), width: Math.round(r.width * k), height: Math.round(r.height * k) };
  return rect.width > 0 && rect.left + rect.width <= width && rect.top + rect.height <= height ? rect : null;
}

/** The week whose picture the tile shows and its version: the address of a piece changes when NEXON's picture does. */
export type SundayArt = { week: string; v: string };

/** Where the page loads a piece from (app/api/sunday/art/route.ts). */
export const artSrc = (art: SundayArt, part: ArtPart) => `/api/sunday/art?week=${art.week}&part=${part}&v=${art.v}`;

/** A short, stable tag of a picture address. */
export function artVersion(url: string): string {
  let h = 5381;
  for (let i = 0; i < url.length; i++) h = Math.imul(h, 33) ^ url.charCodeAt(i);
  return (h >>> 0).toString(36);
}

/** The newest week up to the given Sunday with a notice picture (the Cron reads them; the bundled history has none). */
export function latestArt(weeks: SundayWeek[], sunday: string): SundayArt | null {
  for (let i = weeks.length - 1; i >= 0; i--) {
    const w = weeks[i];
    if (w.date > sunday) continue;
    const url = (w.images ?? []).map(nexonUrl).find(Boolean);
    if (url) return { week: w.date, v: artVersion(url) };
  }
  return null;
}
