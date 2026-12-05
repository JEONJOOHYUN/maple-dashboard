import { useId } from "react";

/**
 * Ties a row of tabs to the panel under it, as WAI-ARIA tabs: each tab names the panel it controls, the panel is
 * named by the tab on show, and only that tab is a stop for Tab (the arrows move between them, components/ui/roving.ts).
 * Spread `tab(id, selected)` on each tab button and `panel(selected)` on what the tabs switch.
 */
export function useTabWiring<T extends string>() {
  const base = useId();
  return {
    tab: (id: T, selected: T) => ({
      role: "tab" as const,
      id: `${base}-tab-${id}`,
      "aria-selected": id === selected,
      "aria-controls": `${base}-panel`,
      tabIndex: id === selected ? 0 : -1,
    }),
    panel: (selected: T) => ({ role: "tabpanel" as const, id: `${base}-panel`, "aria-labelledby": `${base}-tab-${selected}` }),
  };
}

export type TabWiring<T extends string> = ReturnType<typeof useTabWiring<T>>;
