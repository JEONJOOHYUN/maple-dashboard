import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { PILL_LINK, PillArrow } from "@/components/home/more-link";
import { NoticeImage } from "@/components/sunday/notice-image";
import { Digits } from "@/components/ui/digits";
import { artSrc } from "@/lib/sunday/art";
import { pct, type SundayHomeData } from "@/lib/sunday/view";
import { cn } from "@/lib/utils";

/** Benefit lines on the tile; a Sunday with more says how many are left ("자세히" has them all). */
const MAX_ROWS = 5;

/** The see-through panels over the night sky, and the pills on it. */
const GLASS = "rounded-xl bg-[oklch(0.24_0.13_268_/_0.62)] shadow-[inset_0_0_0_1px_oklch(1_0_0_/_0.13)] backdrop-blur-md";
const PILL = cn(PILL_LINK, "pointer-events-auto bg-[oklch(0.24_0.13_268_/_0.6)] text-white shadow-[inset_0_0_0_1px_oklch(1_0_0_/_0.2)] backdrop-blur-md hover:bg-[oklch(0.3_0.13_268_/_0.75)]");
const SUN = "text-[oklch(0.89_0.16_95)]";

/**
 * The Sunday tile of the home page (user 2026-12-06, mock-up "C 다듬기 2"): NEXON's own Sunday picture in the sky of
 * the tile — the sun and logo on the right, the ground of the banner along the bottom, both cut from the newest notice
 * (app/api/sunday/art), so the season changes with NEXON's picture. On the left, how many days are left and the
 * benefits: the recorded ones, or the likeliest five until the notice; under them the next Sunday's best pick or the
 * notice day, and the next shining and miracle as one date each. No "○○데이" names (user: they only confused).
 * The tile is dark in both themes, like the picture. The whole tile opens /sunday for a pointer; the keyboard and
 * screen readers get the "자세히" link.
 */
export function SundayHomeCard({ thisWeek: week, prediction, art }: SundayHomeData) {
  const recorded = week.recorded;
  const dday = week.daysLeft <= 0 ? "오늘" : `D-${week.daysLeft}`;
  const rows = recorded
    ? recorded.rows.map((r) => ({ name: r.name, value: r.amount }))
    : [...prediction.picks].sort((a, b) => b.p - a.p).map((o) => ({ name: o.label, value: pct(o.p) }));
  const shown = rows.slice(0, MAX_ROWS);
  const top = [...prediction.picks].sort((a, b) => b.p - a.p)[0];
  const cells = [
    recorded
      ? // The likeliest one by its short name, without its odds (user 2026-12-06): the list above has those before the notice.
        { label: "다음 주", value: top?.short ?? "-" }
      : week.announced
        ? { label: "넥슨 공지", value: "나옴" }
        : { label: "넥슨 공지 예정", value: week.noticeLabel },
    // "샤이닝 스타포스" · "미라클": the first word alone where the boxes get narrow (a phone).
    ...prediction.bigDays.map((d) => {
      const [word, ...rest] = d.label.replace(" 타임", "").split(" ");
      return { label: word, more: rest.length ? ` ${rest.join(" ")}` : "", value: d.dateLabel };
    }),
  ];
  return (
    <section
      aria-label="이번 주 썬데이 메이플"
      className="dark @container relative min-w-0 flex-[7_1_460px] overflow-hidden rounded-[1rem] border border-transparent bg-linear-to-b from-[oklch(0.33_0.2_266)] via-[oklch(0.37_0.19_268)] via-55% to-[oklch(0.4_0.13_285)] text-white shadow-tile"
    >
      {art && (
        <>
          {/* NEXON's picture, decoration only (the words are all in the panels). The ground runs under the panels at any
              width; the sun and logo only where the tile is wide enough for them to sit beside the panels,
              shrinking to the room the panels leave. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- a piece cut on our server, already the size shown */}
          <img
            src={artSrc(art, "ground")}
            alt=""
            decoding="async"
            className="pointer-events-none absolute right-0 bottom-0 w-[125%] max-w-none [mask-image:linear-gradient(to_bottom,transparent,#000_45%)]"
          />
          {/* eslint-disable-next-line @next/next/no-img-element -- a piece cut on our server, already the size shown */}
          <img
            src={artSrc(art, "hero")}
            alt=""
            // Lazy: hidden on narrow tiles, where it is then never fetched.
            loading="lazy"
            decoding="async"
            className="pointer-events-none absolute top-[60px] -right-1.5 hidden w-[min(330px,calc(100%-330px))] [mask-image:radial-gradient(closest-side,#000_78%,transparent)] @min-[540px]:block"
          />
        </>
      )}
      <Link href="/sunday" aria-hidden="true" tabIndex={-1} className="absolute inset-0 rounded-[1rem]" />
      {/* Above the link but letting presses through to it, except the pills and the names cut short (their bubble). */}
      <div className="pointer-events-none relative flex h-full flex-col gap-3.5 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={cn("text-[13px] font-bold", SUN)}>썬데이 메이플</span>
          <div className="flex flex-wrap gap-1.5">
            {recorded && <NoticeImage images={recorded.images} label={week.label} icon={false} className={cn(PILL, "hover:no-underline")} />}
            {recorded?.noticeUrl && (
              <a href={recorded.noticeUrl} target="_blank" rel="noreferrer" className={cn(PILL, "pr-[7px]")}>
                공지사항
                <ExternalLink className="size-3 text-white/70" aria-hidden="true" />
              </a>
            )}
            <Link href="/sunday" aria-label="썬데이 메이플 자세히" className={cn(PILL, "pr-[7px]")}>
              자세히
              <PillArrow />
            </Link>
          </div>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
          <b className="font-num text-[56px] leading-[0.9] whitespace-nowrap sm:text-[64px]">{dday}</b>
          <span className="text-[15px] font-semibold text-[oklch(0.86_0.05_270)]">{recorded ? week.label : `${prediction.label} 예측`}</span>
        </div>
        <ul className={cn(GLASS, "w-full px-4 py-1 @min-[560px]:w-[340px]")} aria-label={recorded ? `${week.label} 혜택` : `${prediction.label} 나올 만한 혜택`}>
          {shown.map((row) => (
            <li key={row.name} className="flex items-baseline justify-between gap-3 py-1.5 text-sm text-[oklch(0.93_0.03_270)] not-first:shadow-[inset_0_1px_0_oklch(1_0_0_/_0.08)]">
              <span className="pointer-events-auto min-w-0 truncate" data-tip={row.name}>
                {row.name}
              </span>
              {row.value && (
                <b className={cn("shrink-0 font-bold whitespace-nowrap", SUN, !recorded && "font-num")}>{recorded ? row.value : <Digits>{row.value}</Digits>}</b>
              )}
            </li>
          ))}
          {rows.length > shown.length && <li className="pb-1.5 text-xs text-[oklch(0.8_0.05_270)]">외 {rows.length - shown.length}개</li>}
        </ul>
        <dl className={cn(GLASS, "mt-auto flex w-full @min-[560px]:w-[340px]")}>
          {cells.map((c) => (
            // The first box holds the longest words ("12월 11일(금)"): a little wider than the two dates.
            <div key={c.label} className="flex min-w-0 flex-1 flex-col gap-0.5 px-3 py-2 first:flex-[1.3] not-first:shadow-[inset_1px_0_0_oklch(1_0_0_/_0.1)]">
              <dt className="truncate text-[11px] text-[oklch(0.82_0.06_270)]">
                {c.label}
                {"more" in c && <span className="hidden @min-[400px]:inline">{c.more}</span>}
              </dt>
              <dd className="truncate text-[13px] font-bold whitespace-nowrap">{c.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
