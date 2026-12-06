import { nexonUrl } from "../nexon/url.ts";
import { latestArt, type SundayArt } from "./art.ts";
import { splitBenefit, type BenefitRow } from "./benefit.ts";
import { bundleLabel, bundleShort, bundleTheme, isBigBundle, type ThemeId } from "./bundles.ts";
import { DAY, kstClock, kstDate } from "../kst.ts";
import { SUNDAYS, dateLabel, noticeUrl, predictionTarget, upcomingSunday, type SundayWeek } from "./history.ts";
import { HIT_WEEKS, recentHits, type HitRecord } from "./hits.ts";
import { shownPrediction, type MlScores } from "./ml.ts";
import { noticeTime } from "./notice-time.ts";
import { SEASON_PATCHES, bigDayWindow, kindOf, nextBigDays, shownPicks, type BundleKind, type BundleOdds, type SeasonPatch } from "./predict.ts";

export type WeekView = {
  date: string;
  label: string;
  /** The all-day event that names the week ("미라클 타임"), or null: other weeks are their benefits (no "○○데이"). */
  headline: string | null;
  special: boolean;
  bundles: string[];
  /** One line of the week: the other bundles under a headline, or the raw benefits when nothing else names them. */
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

export type OddsView = BundleOdds & { label: string; short: string; theme: ThemeId | null; kind: BundleKind };

/** The next shining / miracle as one Sunday (predict.ts nextBigDays), with the usual gap it comes from. */
export type BigDayView = {
  id: string;
  label: string;
  date: string;
  /** "12월 13일" */
  dateLabel: string;
  /** "보통 4~6주 간격" */
  gap: string;
  /** "지난 13번 중 8번" */
  record: string;
  lastLabel: string;
};

export type SundayPageData = {
  /** `daysLeft` = days until the Sunday, 0 on the day itself. */
  thisWeek: {
    date: string;
    label: string;
    isToday: boolean;
    daysLeft: number;
    /** When the notice goes up (notice-time.ts): "12월 11일(금)", earlier when that Friday is a holiday. */
    noticeLabel: string;
    announced: boolean;
    recorded: WeekView | null;
  };
  prediction: {
    date: string;
    label: string;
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
export type SundayHomeData = {
  thisWeek: SundayPageData["thisWeek"];
  prediction: Omit<SundayPageData["prediction"], "hits">;
  /** The newest notice picture up to this Sunday: this week's once recorded, the last one's before. */
  art: SundayArt | null;
};

/** A probability as both Sunday pages write it: "64%". */
export const pct = (p: number) => `${Math.round(p * 100)}%`;

/** A week whose benefits are all tied to events (the line of a week with nothing else). */
export const EVENT_ONLY = "이벤트 연계 혜택만";

/** The all-day events that name a week: shining / miracle, then sol erda time. */
function weekHeadline(w: SundayWeek): string | null {
  const big = [...w.bundles].find(isBigBundle) ?? (w.bundles.has("sol-erda-time") ? "sol-erda-time" : undefined);
  return big ? bundleLabel(big) : null;
}

export function weekView(w: SundayWeek): WeekView {
  const headline = weekHeadline(w);
  const others = [...w.bundles].map(bundleLabel).filter((l) => l !== headline);
  return {
    date: w.date,
    label: dateLabel(w.date),
    headline,
    special: w.special,
    bundles: [...w.bundles].map(bundleLabel),
    // Never the headline again (a miracle week is its one benefit): empty then.
    detail: (others.length ? others : w.items.map((it) => it.name).filter((n) => n !== headline)).join(" · "),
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
  return `${dateLabel(kstDate(t))} ${kstClock(t)}`;
}

const odds = (r: BundleOdds): OddsView => ({ ...r, label: bundleLabel(r.id), short: bundleShort(r.id), theme: bundleTheme(r.id) ?? null, kind: kindOf(r.id) });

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
  const notice = noticeTime(sunday);
  const target = predictionTarget(now, weeks);
  const { p, ml } = shownPrediction(weeks, target, mlRows, patches);
  const next = nextBigDays(weeks, target, patches);

  return {
    thisWeek: {
      date: sunday,
      label: dateLabel(sunday),
      isToday: today === sunday,
      daysLeft: Math.round((Date.parse(sunday) - Date.parse(today)) / DAY),
      noticeLabel: dateLabel(notice.date),
      announced: now.getTime() >= notice.at,
      recorded: recordedWeek ? weekView(recordedWeek) : null,
    },
    prediction: {
      date: target,
      label: dateLabel(target),
      picks: shownPicks(p).map((id) => odds(p.ranked.find((r) => r.id === id)!)),
      ranked: p.ranked.filter((r) => r.p >= 0.02).map(odds),
      bigDays: (["shining", "miracle"] as const).flatMap((id) => {
        const date = next[id];
        const w = bigDayWindow(weeks, id, target);
        if (!date || !w?.last) return [];
        return [
          {
            id,
            label: bundleLabel(id),
            date,
            dateLabel: dateLabel(date, false),
            gap: `보통 ${w.minWeeks}~${w.maxWeeks}주 간격`,
            record: `지난 ${w.total}번 중 ${w.covered}번`,
            lastLabel: dateLabel(w.last),
          },
        ];
      }),
      missingWeeks: p.missingWeeks,
      ml: ml !== null,
    },
    art: latestArt(weeks, sunday),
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
