import { nexonUrl } from "../nexon/url.ts";
import { splitBenefit, type BenefitRow } from "./benefit.ts";
import { THEMES, bundleLabel, bundleTheme, isBigBundle, type ThemeId } from "./bundles.ts";
import { DAY, kstDate, kstStamp } from "../kst.ts";
import { SUNDAYS, addWeeks, dateLabel, noticeUrl, predictionTarget, upcomingSunday, type SundayWeek } from "./history.ts";
import { HIT_WEEKS, recentHits, type HitRecord } from "./hits.ts";
import { shownPrediction, type MlScores } from "./ml.ts";
import {
  SEASON_PATCHES,
  bigDayWindow,
  kindOf,
  shownPicks,
  themesOf,
  type BundleKind,
  type BundleOdds,
  type SeasonPatch,
} from "./predict.ts";

export type WeekView = {
  date: string;
  label: string;
  title: string;
  special: boolean;
  themes: ThemeId[];
  bundles: string[];
  /** One-line detail under the title: other bundles, or the raw benefits when the title already names the only bundle. */
  detail: string;
  items: string[];
  /** The benefits as name · amount (the amount shown apart, in bold); the time of a benefit stays with its name. */
  rows: BenefitRow[];
  noticeUrl: string | null;
  /** "11월 13일(금) 10:53" (KST): when the Cron read this week from the notice; null for weeks of the bundled history. */
  updated: string | null;
  /** The notice's own pictures (NEXON's addresses, checked): shown in a window on "원본 그림". */
  images: string[];
};

/** A row of "최근 썬데이": the week and its prediction's cards that came (hits.ts cards; [] = all missed, null = none). */
export type RecentWeekView = WeekView & { hitCards: number[] | null };

export type OddsView = BundleOdds & { label: string; theme: ThemeId | null; kind: BundleKind };

/** "다음 샤이닝 스타포스 타임 2 ~ 4주 후": the usual gap added to the last time it came. */
export type BigDayView = {
  id: string;
  label: string;
  /** Weeks the usual gap points at, counted in Sundays from the upcoming one; the range is over when `overdue`. */
  when: string;
  overdue: boolean;
  /** "보통 4~6주 간격" */
  gap: string;
  /** "지난 13번 중 8번" */
  record: string;
  lastLabel: string;
};

export type SundayPageData = {
  /** `daysLeft` = days until the Sunday, 0 on the day itself. */
  thisWeek: { date: string; label: string; isToday: boolean; daysLeft: number; announced: boolean; recorded: WeekView | null };
  prediction: {
    date: string;
    label: string;
    themes: { id: ThemeId; label: string; day: string; p: number }[];
    /** "사냥데이 유력" when one theme is likely enough, else null. */
    headline: string | null;
    /** The five picks in page order: the one-per-kind three (cards 1 ~ 3), then two more (other likely ones). */
    picks: OddsView[];
    ranked: OddsView[];
    bigDays: BigDayView[];
    missingWeeks: number;
    /** True when this week's foundation-model scores were mixed in (ml.ts); false = the statistical model alone. */
    ml: boolean;
    /** How often cards 1 ~ 3 / the 5 picks held a real benefit over the last 52 recorded Sundays (hits.ts, live). */
    hits: HitRecord;
  };
  recent: RecentWeekView[];
  dataEnd: string;
};

/** What the home card shows: the upcoming Sunday and its prediction, without the hit record and the recent weeks. */
export type SundayHomeData = { thisWeek: SundayPageData["thisWeek"]; prediction: Omit<SundayPageData["prediction"], "hits"> };

/** A probability as both Sunday pages write it: "64%". */
export const pct = (p: number) => `${Math.round(p * 100)}%`;

/** Theme probability needed before we call the week "○○데이 유력" (theme flags hit ~65% in backtests). */
const HEADLINE_P = 0.6;

/** Sundays counted from the upcoming one: 0 = "이번 주", 1 = "다음 주", then "n주 후". */
const weekWord = (n: number) => (n <= 0 ? "이번 주" : n === 1 ? "다음 주" : `${n}주 후`);

function weekRange(lo: number, hi: number): string {
  if (lo >= hi) return weekWord(hi);
  return lo >= 2 ? `${lo} ~ ${hi}주 후` : `${weekWord(lo)} ~ ${weekWord(hi)}`;
}

/** A week whose benefits are all tied to events (its title, and the line under a week with no detail). */
export const EVENT_ONLY = "이벤트 연계 혜택만";

function weekTitle(w: SundayWeek, themes: ThemeId[]): string {
  const big = [...w.bundles].find(isBigBundle);
  if (big) return bundleLabel(big);
  if (w.bundles.has("sol-erda-time")) return bundleLabel("sol-erda-time");
  if (!themes.length) return w.items.length ? "선물 · 기타 혜택" : EVENT_ONLY;
  const labels = themes.map((id) => THEMES.find((x) => x.id === id)!.label);
  return labels.join(" + ") + "데이";
}

export function weekView(w: SundayWeek): WeekView {
  const themes = themesOf(w);
  const title = weekTitle(w, themes);
  const others = [...w.bundles].map(bundleLabel).filter((l) => l !== title);
  return {
    date: w.date,
    label: dateLabel(w.date),
    title,
    special: w.special,
    themes,
    bundles: [...w.bundles].map(bundleLabel),
    detail: (others.length ? others : w.items.map((it) => it.name)).join(" · "),
    items: w.items.map((it) => it.name + (it.time ? ` (${it.time})` : "")),
    rows: w.items.map((it) => {
      const row = splitBenefit(it.name);
      return it.time ? { ...row, name: `${row.name} (${it.time})` } : row;
    }),
    noticeUrl: w.notice.length ? noticeUrl(w.notice[w.notice.length - 1]) : null,
    updated: w.updated ? timeLabel(w.updated) : null,
    images: (w.images ?? []).map(nexonUrl).filter(Boolean),
  };
}

/** "11월 13일(금) 10:53" in Korea time, or null when the text is not a time. */
function timeLabel(iso: string): string | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  // kstStamp ends in the time ("11/13 10:53").
  return `${dateLabel(kstDate(t))} ${kstStamp(t).slice(-5)}`;
}

const odds = (r: BundleOdds): OddsView => ({ ...r, label: bundleLabel(r.id), theme: bundleTheme(r.id) ?? null, kind: kindOf(r.id) });

/**
 * The home card's part of getSundayPageData, the same numbers without the hit record (52 Sundays predicted again) and
 * the 16 recent weeks: those cost most of the time and the card shows neither.
 * `patches` = the season patch dates (live.ts loadSeasonPatches: the bundled list + the ones the Cron found).
 */
export function getSundayHomeData(
  now: Date,
  weeks: SundayWeek[] = SUNDAYS,
  mlRows: MlScores[] = [],
  patches: SeasonPatch[] = SEASON_PATCHES,
): SundayHomeData {
  const today = kstDate(now.getTime());
  const sunday = upcomingSunday(now);
  const recordedWeek = weeks.find((w) => w.date === sunday) ?? null;
  // The notice goes up on Friday 10:00 KST (= Friday 01:00 UTC), two days before the Sunday.
  const announced = now.getTime() >= Date.parse(sunday) - 2 * DAY + 3_600_000;
  const target = predictionTarget(now, weeks);
  const { p, ml } = shownPrediction(weeks, target, mlRows, patches);
  const themes = THEMES.map((x) => ({ id: x.id, label: x.label, day: x.day, p: p.themes[x.id] }));
  const top = [...themes].sort((a, b) => b.p - a.p)[0];

  return {
    thisWeek: {
      date: sunday,
      label: dateLabel(sunday),
      isToday: today === sunday,
      daysLeft: Math.round((Date.parse(sunday) - Date.parse(today)) / DAY),
      announced,
      recorded: recordedWeek ? weekView(recordedWeek) : null,
    },
    prediction: {
      date: target,
      label: dateLabel(target),
      themes,
      headline: top.p >= HEADLINE_P ? `${top.day} 유력` : null,
      picks: shownPicks(p).map((id) => odds(p.ranked.find((r) => r.id === id)!)),
      ranked: p.ranked.filter((r) => r.p >= 0.02).map(odds),
      bigDays: ["shining", "miracle"].flatMap((id) => {
        const w = bigDayWindow(weeks, id, target);
        if (!w?.last) return [];
        const to = addWeeks(w.last, w.maxWeeks);
        const weeksAhead = (date: string) => Math.round((Date.parse(date) - Date.parse(sunday)) / 604_800_000);
        return [
          {
            id,
            label: bundleLabel(id),
            // Sundays before the predicted one are already known, so the range starts there at the earliest.
            when: weekRange(Math.max(weeksAhead(addWeeks(w.last, w.minWeeks)), weeksAhead(target)), weeksAhead(to)),
            overdue: target > to,
            gap: `보통 ${w.minWeeks}~${w.maxWeeks}주 간격`,
            record: `지난 ${w.total}번 중 ${w.covered}번`,
            lastLabel: dateLabel(w.last),
          },
        ];
      }),
      missingWeeks: p.missingWeeks,
      ml: ml !== null,
    },
  };
}

/** `patches` = the season patch dates (live.ts loadSeasonPatches: the bundled list + the ones the Cron found). */
export function getSundayPageData(
  now: Date,
  weeks: SundayWeek[] = SUNDAYS,
  mlRows: MlScores[] = [],
  patches: SeasonPatch[] = SEASON_PATCHES,
): SundayPageData {
  const { thisWeek, prediction } = getSundayHomeData(now, weeks, mlRows, patches);
  // 16 weeks up to this Sunday (itself once recorded): phones show the first 8, wide screens fill the height of the odds
  // card next to it and scroll the rest.
  const recent = weeks.filter((w) => w.date <= thisWeek.date).slice(-16).reverse();
  const hits = recentHits(weeks, mlRows, HIT_WEEKS, patches);
  return {
    thisWeek,
    prediction: { ...prediction, hits },
    recent: recent.map((w) => ({ ...weekView(w), hitCards: hits.cards[w.date] ?? null })),
    dataEnd: weeks.at(-1)?.date ?? "",
  };
}
