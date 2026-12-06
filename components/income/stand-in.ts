import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** What the stand-in hands over to the real popover: a press made while waiting, and whether it had the focus. */
export type StandInHand = { pressed: boolean; focused: RefObject<boolean> };

/**
 * A popover's trigger while the popover's code (Base UI Popover, floating-ui and the focus handling) is on the way,
 * as MenuSelect does (components/ui/menu-select.tsx): the code is asked for when the button first shows, and the
 * stand-in looks the same. Unlike MenuSelect's it stays pressable: a press is kept and the popover opens as soon as
 * it comes, and the focus moves over to the real trigger, so nothing is pressed twice or dropped.
 */
export function useStandIn() {
  const [pressed, setPressed] = useState(false);
  const focused = useRef(false);
  const onClick = useCallback(() => setPressed(true), []);
  // Let go while the stand-in is still on the page (React detaches a ref before it takes the node out), so the
  // active element tells whether it had the focus.
  const ref = useCallback(
    (el: HTMLButtonElement | null) => () => {
      focused.current = !!el && document.activeElement === el;
    },
    []
  );
  const hand: StandInHand = { pressed, focused };
  return { hand, props: { type: "button" as const, "aria-haspopup": "dialog" as const, "aria-expanded": false, onClick, ref } };
}

/**
 * The real popover's side, once: the focus the stand-in had goes to `trigger`, and a press kept by it opens the
 * popover a frame later. Not on the first frame: Base UI marks the start of an opening only when it sees one, so a
 * popover drawn open from the start would skip its entering motion.
 */
export function useTakeOver(hand: StandInHand | undefined, trigger: RefObject<HTMLElement | null>, open: () => void) {
  useLayoutEffect(() => {
    if (hand?.focused.current) trigger.current?.focus();
    // Only what the stand-in left at the moment this came; nothing later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!hand?.pressed) return;
    const frame = requestAnimationFrame(open);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
