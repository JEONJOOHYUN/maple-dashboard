"use client";

// The segmented control, apart from components/ev/ui.tsx (which re-exports it) so a page that needs only this does not
// take the whole calculator kit with it.
import type { ReactNode } from "react";
import { radioWiring } from "@/components/ui/roving";
import { cn } from "@/lib/utils";

/**
 * The dark note that shows over a control on hover or keyboard focus, hidden until then: the caller places it and says
 * which hover or focus shows it (a group-…:opacity-100).
 */
export const HINT_BUBBLE =
  "pointer-events-none absolute z-10 rounded-md bg-foreground px-2 py-1 text-[11px] font-medium whitespace-nowrap text-background opacity-0 shadow-sm transition-opacity duration-150 ease-out";

/**
 * Segmented control (tabs inside a muted track). `hint` = a short note shown above the option on mouse hover or
 * keyboard focus (user, 2026-11-16); neither exists on a phone, so anything a phone needs stays on screen.
 * A `disabled` option cannot be picked and says so (dimmed, no hover, no press).
 */
export function Segment<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: { id: T; label: ReactNode; hint?: string; disabled?: boolean }[];
  onChange: (id: T) => void;
  label: string;
  className?: string;
}) {
  // One stop for Tab, as a group of radios is: the picked option, or the first that can be picked.
  const wire = radioWiring(label, options.filter((o) => !o.disabled).map((o) => o.id), value, onChange);
  return (
    <div {...wire.group} className={cn("grid gap-0.5 rounded-xl bg-muted p-1", className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o, i) => {
        const on = value === o.id;
        const props = {
          ...wire.radio(o.id),
          disabled: o.disabled,
          className: cn(
            "h-[34px] min-w-0 truncate rounded-lg text-[13px] transition-[background-color,color,box-shadow,scale] duration-150 ease-out enabled:active:scale-[0.96] disabled:opacity-40",
            // The transparent border is the pill's edge where shadows are not drawn (forced colours); it takes its 1px
            // from the padding, so the words have the same room picked or not.
            on ? "border border-transparent bg-card px-[7px] font-bold text-foreground shadow-tile" : "px-2 text-muted-foreground enabled:hover:text-foreground"
          ),
        };
        const content = (
          <>
            {o.label}
            {o.hint && <span className="sr-only">, {o.hint}</span>}
          </>
        );
        // A label that is cut can still be read whole.
        if (!o.hint)
          return (
            <button key={o.id} {...props} data-tip={typeof o.label === "string" ? o.label : undefined}>
              {content}
            </button>
          );
        // The hint is plain CSS, shown under the pointer and on keyboard focus. Not the shared Tooltip: this file is
        // on every calculator page, and the popup library behind that part put 32KB (compressed) on the two pages that
        // did not have it (MVP · 핀볼). Outside the button (it truncates), pinned to the track's edge at either end.
        return (
          <span key={o.id} className="group/seg relative flex min-w-0">
            <button {...props} className={cn(props.className, "flex-1")}>
              {content}
            </button>
            <span
              aria-hidden="true"
              className={cn(
                HINT_BUBBLE,
                "bottom-full mb-1.5 group-focus-within/seg:opacity-100 group-hover/seg:opacity-100",
                i === 0 ? "left-0" : i === options.length - 1 ? "right-0" : "left-1/2 -translate-x-1/2"
              )}
            >
              {o.hint}
            </span>
          </span>
        );
      })}
    </div>
  );
}
