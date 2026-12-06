"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { MoreLink } from "@/components/home/more-link";
import type { NewsSlide } from "@/lib/home/news-parse";
import { useStored } from "@/lib/use-stored";
import { EmptyLine } from "@/components/ui/empty-line";

/** Seconds a page of pictures stays before the next one comes (user, 2026-11-13: "몇 초마다 옆 이미지로"). */
const EVERY_MS = 4500;

/**
 * NEXON's notice pictures in a row that moves on by itself, a page at a time: two pictures a page, one on a phone —
 * the same for events and the cash shop, which sit side by side (user, 2026-11-13). Every picture is shown in one
 * frame shape (14 : 5) so the two rows are the same height: event pictures (285 × 120) lose a little off the top and
 * bottom, cash shop pictures (443 × 130) a little off the sides. The row is a scroll area with snap points, so a
 * swipe or the arrows move it too. It stands still while the pointer or the focus is on it, for people who asked for less motion,
 * and once the pause button by the title is pressed (WCAG 2.2.2: a touch screen had no way to stop it — a11y audit
 * 2026-12-05); that choice is kept for both rows.
 * The pictures are NEXON's own addresses from the Open API, shown as they are (never stored or resized by us).
 */
export function ThumbCarousel({ title, more, slides, empty }: { title: string; more: string; slides: NewsSlide[]; empty: string }) {
  const track = useRef<HTMLUListElement>(null);
  // The pointer and the focus are kept apart: the row stands still while either is on the card. As one flag, the
  // pointer leaving started it again under a focused arrow button (Codex review, 2026-11-13).
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [paused, setPaused] = useStored("home:slidesPaused", false);
  const held = hover || focus || paused;
  const step = useCallback((dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    const last = el.scrollWidth - el.clientWidth;
    // One page = what is on screen plus the gap after it, so the row lands on the edge of a picture: by the width
    // alone it stopped a gap short and the picture before showed as a sliver on the left.
    const page = el.clientWidth + (parseFloat(getComputedStyle(el).columnGap) || 0);
    // Past either end it goes round to the other one.
    if (dir === 1 && el.scrollLeft >= last - 4) el.scrollTo({ left: 0 });
    else if (dir === -1 && el.scrollLeft <= 4) el.scrollTo({ left: last });
    else el.scrollTo({ left: Math.round((el.scrollLeft + dir * page) / page) * page });
  }, []);
  useEffect(() => {
    if (held || slides.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      if (!document.hidden) step(1);
    }, EVERY_MS);
    return () => window.clearInterval(id);
  }, [held, slides.length, step]);

  // On the pictures' two ends, shown while the pointer is on the row or a key reaches them. A touch screen swipes, so
  // there they are gone: unseen, they took the taps on both ends of a picture.
  const arrow = "pointer-events-auto flex size-8 items-center justify-center rounded-full tile-edge bg-background/90 text-foreground opacity-0 transition-[opacity,background-color,scale] group-hover/row:opacity-100 focus-visible:opacity-100 active:scale-[0.96] [@media(hover:none)]:hidden";
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col gap-3 tile p-4 sm:p-5"
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocusCapture={() => setFocus(true)}
      onBlurCapture={() => setFocus(false)}
    >
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold whitespace-nowrap">{title}</h2>
        <span className="flex items-center gap-1">
          {slides.length > 1 && (
            <button
              type="button"
              aria-label={`${title} 자동 넘김 멈춤`}
              aria-pressed={paused}
              onClick={() => setPaused(!paused)}
              className="flex size-7 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-focus"
            >
              {paused ? <Play className="size-3.5" aria-hidden="true" /> : <Pause className="size-3.5" aria-hidden="true" />}
            </button>
          )}
          <MoreLink href={more} />
        </span>
      </div>
      {slides.length === 0 ? (
        <EmptyLine className="rounded-lg bg-muted px-4 py-8">{empty}</EmptyLine>
      ) : (
        <div className="group/row @container relative">
        <ul ref={track} className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth [scrollbar-width:none] motion-reduce:scroll-auto [&::-webkit-scrollbar]:hidden">
          {slides.map((slide) => (
            <li key={slide.id} className="min-w-0 shrink-0 basis-full snap-start sm:basis-[calc((100%-12px)/2)]">
              {/* A title cut at two lines shows whole in the site's bubble (data-tip), like the lists below. */}
              <a href={slide.url} target="_blank" rel="noreferrer" data-tip={slide.title} className="group flex flex-col rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-focus">
                {/* eslint-disable-next-line @next/next/no-img-element -- NEXON's notice picture, shown as is (never stored or resized by us) */}
                <img src={slide.img} alt="" loading="lazy" className="aspect-[14/5] w-full rounded-lg bg-muted object-cover image-line" />
                <span className="mt-2.5 flex items-start gap-2">
                  <b className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold text-balance transition-colors group-hover:text-primary-text">{slide.title}</b>
                  {/* pt-0.5: 11px words are drawn about 1px high in a pill; 2px on top puts their ink in the middle (measured, design.md). */}
                  {slide.badge && <span className="inline-flex h-[22px] min-w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft px-[7px] pt-0.5 text-[11px] font-bold whitespace-nowrap text-primary-text">{slide.badge}</span>}
                </span>
                {slide.meta && <span className="text-xs text-muted-foreground">{slide.meta}</span>}
              </a>
            </li>
          ))}
        </ul>
        {slides.length > 1 && (
          // As tall as one picture (14 : 5 of a slide's width), so the arrows sit at the pictures' middle whatever the text under them.
          <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[calc(100cqw*5/14)] items-center justify-between px-2 sm:h-[calc((100cqw-12px)/2*5/14)]">
            <button type="button" aria-label={`${title} 이전`} onClick={() => step(-1)} className={arrow}>
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <button type="button" aria-label={`${title} 다음`} onClick={() => step(1)} className={arrow}>
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
        </div>
      )}
    </section>
  );
}
