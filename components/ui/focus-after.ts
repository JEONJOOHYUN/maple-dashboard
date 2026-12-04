import { useLayoutEffect, useRef } from "react";

/**
 * Focus for after a press that takes the pressed control out of the page (a row removed, a chip that turns into its
 * fields): the function it returns is told where the focus should go, and gives it once the page shows the result.
 */
export function useFocusAfter() {
  const next = useRef<(() => HTMLElement | null | undefined) | null>(null);
  useLayoutEffect(() => {
    next.current?.()?.focus();
    next.current = null;
  });
  return (find: () => HTMLElement | null | undefined) => void (next.current = find);
}
