"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

// The site's one hover bubble. An element asks for it with `data-tip` (lines split by "\n"; with more than one, the
// first is the heading). One listener and one bubble for the whole page, instead of a tooltip component per row:
// tables here run to hundreds of rows. The bubble only comes when it adds something — when the words are not on the
// screen already, or are cut short there. `data-tip-parent` = judge the parent instead (a button laid over a card
// whose name is cut below it). Touch gets nothing, as with the browser's own title box. Words that are not on the
// screen also go to screen readers through `extraTip` (lib/tip.ts).
// WCAG 2.2 1.4.13: the pointer can move onto the bubble (it takes the pointer, with a short grace on leaving), Esc
// closes it without moving the focus, and a bubble opened by the keyboard stays while its element keeps the focus.

const WAIT = 500;
/** Moving from one bubble to the next within this long opens the next at once. */
const STILL_OPEN = 300;
/** How long the bubble waits after the pointer leaves its element, so the pointer can move onto it. */
const GRACE = 120;
const GAP = 8;
const EDGE = 8;

type Tip = { id: number; lines: string[]; rect: DOMRect };

const flat = (s: string) => s.replace(/\s+/g, " ").trim();

function worth(el: HTMLElement, text: string): boolean {
  const scope = el.hasAttribute("data-tip-parent") && el.parentElement ? el.parentElement : el;
  const want = flat(text);
  if (!flat(scope.textContent ?? "").includes(want)) return true;
  // The same words are on the screen: only when an element holding them is cut, on one line or after a few.
  for (const node of [scope, ...scope.querySelectorAll<HTMLElement>("*")]) {
    if (node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1) continue;
    const own = flat(node.textContent ?? "");
    if (own && want.includes(own)) return true;
  }
  return false;
}

export function TipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let timer = 0;
    // Grace after the pointer leaves the element or the bubble (WCAG 2.2 1.4.13, hoverable): the pointer can cross the
    // gap onto the bubble and stay there. 0 = not running.
    let leaveTimer = 0;
    let current: HTMLElement | null = null;
    let shown = false;
    let closedAt = -Infinity;
    let id = 0;
    // The element with a bubble that holds the keyboard focus: its bubble stays while it keeps the focus (persistent).
    let focused: HTMLElement | null = null;
    // Closed with Esc: not opened again until the pointer or the focus has left it (dismissible).
    let dismissed: HTMLElement | null = null;
    // Where the pointer went while the grace runs: its bubble comes when the grace ends.
    let next: HTMLElement | null = null;

    const hide = () => {
      clearTimeout(timer);
      clearTimeout(leaveTimer);
      leaveTimer = 0;
      current = null;
      if (shown) {
        shown = false;
        closedAt = performance.now();
        setTip(null);
      }
    };
    const show = (el: HTMLElement) => {
      if (el === dismissed) return;
      const text = el.dataset.tip?.trim();
      if (!text || !worth(el, text)) return;
      current = el;
      const open = () => {
        if (current !== el || !el.isConnected) return;
        shown = true;
        setTip({ id: ++id, lines: text.split("\n"), rect: el.getBoundingClientRect() });
      };
      if (performance.now() - closedAt < STILL_OPEN) open();
      else timer = window.setTimeout(open, WAIT);
    };
    const target = (node: EventTarget | null) => (node instanceof Element ? node.closest<HTMLElement>("[data-tip]") : null);
    const onBubble = (node: EventTarget | null) => node instanceof Node && !!box.current?.contains(node);
    const held = () => current !== null && current === focused;
    const stay = () => {
      clearTimeout(leaveTimer);
      leaveTimer = 0;
    };

    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      if (onBubble(e.target)) return stay();
      const el = target(e.target);
      if (el !== dismissed) dismissed = null;
      if (el && el === current) return stay();
      // Not open yet: the wait starts over for the new element, as before.
      if (!shown) {
        hide();
        if (el) show(el);
        return;
      }
      // Kept by the focus: moving over places without a bubble changes nothing.
      if (held() && !el) return stay();
      next = el;
      if (!leaveTimer)
        leaveTimer = window.setTimeout(() => {
          const to = next;
          hide();
          if (to) show(to);
        }, GRACE);
    };
    const out = (e: PointerEvent) => {
      if (!e.relatedTarget && !held()) hide();
    };
    const down = (e: PointerEvent) => {
      if (!onBubble(e.target)) hide();
    };
    const focusIn = (e: FocusEvent) => {
      const el = target(e.target);
      if (el && el === e.target && el.matches(":focus-visible")) {
        focused = el;
        dismissed = null;
        hide();
        show(el);
      } else focused = null;
    };
    const focusOut = (e: FocusEvent) => {
      if (e.target === focused) focused = null;
      if (e.target === current) hide();
    };
    // Esc closes the bubble and leaves the focus where it is; the key still reaches whatever else listens for it.
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !current) return;
      dismissed = current;
      hide();
    };
    // A bubble kept by the focus follows its element; any other closes, as the pointer is no longer where it was.
    const moved = () => {
      const el = current;
      if (el && shown && held()) setTip((t) => t && { ...t, rect: el.getBoundingClientRect() });
      else hide();
    };
    const opts = { capture: true, passive: true } as const;
    document.addEventListener("pointerover", over, opts);
    document.addEventListener("pointerout", out, opts);
    document.addEventListener("pointerdown", down, opts);
    document.addEventListener("focusin", focusIn, opts);
    document.addEventListener("focusout", focusOut, opts);
    document.addEventListener("keydown", key, opts);
    window.addEventListener("scroll", moved, opts);
    window.addEventListener("resize", moved, opts);
    return () => {
      clearTimeout(timer);
      clearTimeout(leaveTimer);
      document.removeEventListener("pointerover", over, opts);
      document.removeEventListener("pointerout", out, opts);
      document.removeEventListener("pointerdown", down, opts);
      document.removeEventListener("focusin", focusIn, opts);
      document.removeEventListener("focusout", focusOut, opts);
      document.removeEventListener("keydown", key, opts);
      window.removeEventListener("scroll", moved, opts);
      window.removeEventListener("resize", moved, opts);
    };
  }, []);

  // Placed before paint: above the element, below it when the top has no room, kept inside the window.
  useLayoutEffect(() => {
    const el = box.current;
    if (!tip || !el) return;
    const { rect } = tip;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const below = rect.top - h - GAP < EDGE;
    const mid = rect.left + rect.width / 2;
    const left = Math.min(Math.max(mid - w / 2, EDGE), window.innerWidth - w - EDGE);
    el.style.left = `${left}px`;
    el.style.top = `${below ? rect.bottom + GAP : rect.top - h - GAP}px`;
    el.dataset.side = below ? "bottom" : "top";
    if (arrow.current) arrow.current.style.left = `${Math.min(Math.max(mid - left, 10), w - 10)}px`;
  }, [tip]);

  if (!tip) return null;
  const many = tip.lines.length > 1;
  return (
    <div
      key={tip.id}
      ref={box}
      aria-hidden="true"
      className="fixed top-0 left-0 z-50 flex w-max max-w-[min(18rem,calc(100vw-1rem))] flex-col items-start gap-1 rounded-md bg-foreground px-3 py-1.5 text-xs leading-snug text-background transition-[opacity,scale] duration-150 ease-out starting:scale-95 starting:opacity-0 data-[side=bottom]:origin-top data-[side=top]:origin-bottom"
    >
      {tip.lines.map((line, i) => (
        <span key={i} className={many ? (i === 0 ? "font-bold" : "opacity-80") : undefined}>
          {/* Lines break between " · " items, not inside them. */}
          {line.split(" · ").map((piece, j, all) => (
            <span key={j}>
              <span className="inline-block max-w-full break-keep">
                {piece}
                {j < all.length - 1 && " ·"}
              </span>
              {j < all.length - 1 && " "}
            </span>
          ))}
        </span>
      ))}
      <span ref={arrow} className="absolute size-2.5 -translate-x-1/2 rotate-45 rounded-[2px] bg-foreground in-data-[side=bottom]:-top-1 in-data-[side=top]:-bottom-1" />
    </div>
  );
}
