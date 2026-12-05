import { pickWithArrows } from "@/components/ui/roving";
import type { TabWiring } from "@/components/ui/tab-wiring";
import { SteadyText } from "@/components/ui/steady-text";
import { cn } from "@/lib/utils";

/**
 * Underlined tabs that switch what a page shows under them: the views of 강화 기록, the accounts of 숙제 현황.
 * Kept in a file of its own, so a page that uses it does not load the rest of another page's parts. `wiring` comes
 * from `useTabWiring()` in the page, which spreads its `panel(value)` on what the tabs switch.
 */
export function ViewTabs<T extends string>({ views, value, onChange, label, wiring }: { views: { id: T; label: string }[]; value: T; onChange: (id: T) => void; label: string; wiring: TabWiring<T> }) {
  return (
    // An arrow, Home or End moves to a tab and opens it: a view is cheap to show. Tab then goes on into the view.
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={pickWithArrows}
      className="flex gap-0.5 overflow-x-auto border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {views.map((v) => (
        <button
          key={v.id}
          type="button"
          {...wiring.tab(v.id, value)}
          onClick={() => onChange(v.id)}
          className={cn(
            // The ring is drawn inside: the scrolling row would cut one drawn outside.
            "h-10 shrink-0 px-3.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-focus focus-visible:ring-inset",
            value === v.id ? "font-bold text-primary-text shadow-[inset_0_-2px_0_var(--primary)]" : "text-muted-foreground hover:text-foreground"
          )}
        >
          <SteadyText>{v.label}</SteadyText>
        </button>
      ))}
    </div>
  );
}
