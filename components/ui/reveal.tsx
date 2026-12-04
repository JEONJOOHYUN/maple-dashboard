"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { LEAVE_MS, useSelfGlide } from "@/components/ui/glide";
import { cn } from "@/lib/utils";

/** A little over the 0.15s exit of the `reveal` · `reveal-row` utilities in globals.css. */
const FADE_MS = 200;

/**
 * Something that opens and closes under a row. Closing, it fades and moves a few pixels before it leaves the page,
 * instead of vanishing in one frame; opening is the same motion back. Only CSS transitions move it, so closing
 * half-way through opening just turns round.
 * `shown` says whether to render at all; `attrs` go on the element together with the `reveal` class (`reveal-row` on a
 * table row). `leaveMs` = how long it stays after closing: longer when its room shrinks too (glide.ts `LEAVE_MS`).
 * It is removed by the clock, not by a transition event: with reduced motion (no transition at all) or a hidden parent
 * no such event comes, and a panel left mounted would keep its inputs' old state for the next time it opens.
 */
export function useReveal(open: boolean, leaveMs = FADE_MS) {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  useEffect(() => {
    if (open || !shown) return;
    const timer = setTimeout(() => setShown(false), leaveMs);
    return () => clearTimeout(timer);
  }, [open, shown, leaveMs]);
  return { shown, attrs: { "data-open": open, inert: !open } as const };
}

/** The nearest control before `el` in the page that can take focus now: as a rule, the one that opened `el`. */
function controlBefore(el: HTMLElement): HTMLElement | null {
  const controls = document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary, [tabindex]");
  for (let i = controls.length - 1; i >= 0; i--) {
    const c = controls[i];
    // Exactly "before": not inside `el`, not an element around it.
    if (el.compareDocumentPosition(c) !== Node.DOCUMENT_POSITION_PRECEDING) continue;
    if (c.tabIndex >= 0 && !c.matches(":disabled") && !c.closest("[inert]") && c.getClientRects().length > 0) return c;
  }
  return null;
}

/**
 * useReveal as a <div> whose room grows and shrinks with it (useSelfGlide), so what is under it slides. The children
 * shown while it closes are the last ones it had while open, so the caller may pass nothing once it is closed
 * (`{open && …}` inside is fine, and so is state that is cleared on closing).
 */
export function Reveal({
  open,
  returnFocus,
  className,
  children,
  onFocus,
  onBlur,
  ...props
}: ComponentProps<"div"> & {
  open: boolean;
  /** Where focus goes when it closes with the focus inside, when that is not the control just before it. */
  returnFocus?: () => HTMLElement | null;
}) {
  const { shown, attrs } = useReveal(open, LEAVE_MS);
  const ref = useRef<HTMLDivElement>(null);
  // Focus that left a control inside for nowhere: a button that disables itself while it works (저장) drops it to the page.
  const dropped = useRef(false);
  // Closed, it is inert: focus that was inside would fall to the page, and the next Tab would start from the top.
  useLayoutEffect(() => {
    const el = ref.current;
    const at = document.activeElement;
    if (open || !el || !(el.contains(at) || (dropped.current && at === document.body))) return;
    dropped.current = false;
    // Closed by a pointer press (the pressed control shows no focus ring): the page does not scroll to follow the focus.
    const byPointer = el.contains(at) && !at?.matches(":focus-visible");
    (returnFocus?.() ?? controlBefore(el))?.focus({ preventScroll: byPointer });
  }, [open, returnFocus]);
  useSelfGlide(ref, open);
  const [kept, setKept] = useState<ReactNode>(children);
  // Remember what is on show (a new element every render of the parent: one more render of this, then it settles).
  if (open && kept !== children) setKept(children);
  if (!shown) return null;
  return (
    <div
      ref={ref}
      {...props}
      {...attrs}
      onFocus={(e) => {
        dropped.current = false;
        onFocus?.(e);
      }}
      onBlur={(e) => {
        dropped.current = e.relatedTarget === null;
        onBlur?.(e);
      }}
      className={cn("reveal", className)}
    >
      {open ? children : kept}
    </div>
  );
}
