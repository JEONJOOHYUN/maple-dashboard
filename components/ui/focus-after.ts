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

/**
 * For a remove button that goes with its row. The remove buttons of one list share a `data-drop-row` name; call the
 * returned function with the pressed one before its row goes, and the focus moves to the same button on the row that
 * takes its place, else on the row before, else to `fallback` (the list's add control, say) once the list is empty.
 */
export function useDropFocus() {
  const focusAfter = useFocusAfter();
  return (pressed: HTMLElement, fallback?: () => HTMLElement | null | undefined) => {
    const selector = `[data-drop-row="${pressed.dataset.dropRow}"]`;
    const at = [...document.querySelectorAll(selector)].indexOf(pressed);
    focusAfter(() => {
      const left = document.querySelectorAll<HTMLElement>(selector);
      return left[at] ?? left[at - 1] ?? fallback?.();
    });
  };
}
