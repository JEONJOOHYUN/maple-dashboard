import { useCallback, useState } from "react";
import { ROVE_KEYS, roveTo } from "@/lib/rove";

// Arrow keys inside a group that is one stop for Tab (tabs, radios, the days of a calendar). The group takes its keys
// from the end of this file (`pickWithArrows`, `useDayKeys`) and gives `tabIndex` 0 to one item only, -1 to the rest.

/** What is read of a key press: a React event and the browser's own both fit. */
type Key = Pick<KeyboardEvent, "key" | "target" | "altKey" | "ctrlKey" | "metaKey" | "preventDefault">;
type GroupKey = Key & { currentTarget: HTMLElement };

const ENABLED = 'button:enabled:not([aria-disabled="true"])';

/**
 * Moves focus for an arrow, Home or End pressed inside `container`, among what `selector` finds in it (for a grid:
 * every cell, the empty ones too). Gives the item focus went to, or null when the key leads nowhere. A key of the
 * group is the group's either way: an arrow at the edge must not scroll the page under it.
 */
function rove(e: Key, container: HTMLElement, selector: string, columns = 0): HTMLElement | null {
  // Alt + an arrow is the browser's back and forward.
  if (e.altKey || e.ctrlKey || e.metaKey || !ROVE_KEYS.has(e.key)) return null;
  e.preventDefault();
  const items = Array.from(container.querySelectorAll<HTMLElement>(selector));
  const to = roveTo(e.key, items.indexOf(e.target as HTMLElement), items.map((el) => el.matches(ENABLED)), columns);
  if (to < 0) return null;
  items[to].focus();
  return items[to];
}

/** `onKeyDown` of a tablist or a radiogroup: the arrows, Home and End move to a tab or a radio and pick it, as a click does. */
export const pickWithArrows = (e: GroupKey) => rove(e, e.currentTarget, '[role="tab"], [role="radio"]')?.click();

/**
 * The keys of a month's days: seven to a row, every cell a child of the grid, every day with its date in `data-cell`.
 * `props` go on the grid: the arrows, Home and End move among the days, and Enter picks as it did. `at` = the day
 * focus is on ("" while it is elsewhere). That day has to be the grid's stop for Tab: with the stop on another day,
 * Tab from here would land on that day instead of leaving the grid.
 */
export function useDayKeys() {
  const [at, setAt] = useState("");
  // A grid taken away with focus in it (its popup closed with Esc) gets no blur: it lets go of the day as it leaves.
  const ref = useCallback(() => () => setAt(""), []);
  return {
    at,
    props: {
      ref,
      onKeyDown: (e: GroupKey) => void rove(e, e.currentTarget, ":scope > *", 7),
      onFocus: (e: { target: EventTarget }) => setAt((e.target as HTMLElement).dataset.cell ?? ""),
      onBlur: (e: { currentTarget: HTMLElement; relatedTarget: EventTarget | null }) => e.currentTarget.contains(e.relatedTarget as Node | null) || setAt(""),
    },
  };
}

/** The option that is its group's stop for Tab: the picked one, or the first where none is picked. */
export const tabStop = <T>(ids: readonly T[], value: T) => (ids.includes(value) ? value : ids[0]);

/**
 * What every pick-one group shares, whatever it looks like (a segmented track, a row of tabs, two pills): a
 * radiogroup named `label`, one stop for Tab (the picked option, or the first of `ids` when none is), and the arrows,
 * Home and End moving to an option and picking it. Spread `group` on the box and `radio(id)` on each option's button.
 * `ids` = the options that can be picked (one that is disabled is left out, so it is never the stop).
 */
export function radioWiring<T extends string>(label: string, ids: readonly T[], value: T, onChange: (id: T) => void) {
  const stop = tabStop(ids, value);
  return {
    group: { role: "radiogroup" as const, "aria-label": label, onKeyDown: pickWithArrows },
    radio: (id: T) => ({
      type: "button" as const,
      role: "radio" as const,
      "aria-checked": id === value,
      tabIndex: id === stop ? 0 : -1,
      onClick: () => onChange(id),
    }),
  };
}
