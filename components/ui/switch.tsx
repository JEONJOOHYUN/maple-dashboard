import { cn } from "@/lib/utils";

// The two choice controls the site draws itself: an on · off switch, and the wiring of a pick-one group (its look
// stays with each place that has one). Plain buttons, so a page that has them loads no popup or form library.

/**
 * "md" = 40×24 with a 20px knob (the enhance boards, the calculators' boxed rows); "sm" = 38×22 with a 16px knob
 * that takes the button's text colour when on (boss revenue's head).
 */
type SwitchSize = "md" | "sm";
/** What the track is filled with when off: the input fill, or the border colour on a box that is the input fill. */
type SwitchTone = "input" | "border";

const TRACK: Record<SwitchSize, string> = {
  md: "flex h-6 w-10 shrink-0 rounded-full p-0.5 transition-colors",
  sm: "relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors",
};

/** The track's look, on or off (with a 1px edge when off, so it reads on a light fill). */
const trackClass = (on: boolean, size: SwitchSize, tone: SwitchTone) =>
  cn(TRACK[size], on ? "bg-primary" : cn(tone === "border" ? "bg-border" : "bg-input", "shadow-[inset_0_0_0_1px_var(--control)]"));

/** Moved by a transform, so the knob slides and a second press half-way turns it round. */
function Knob({ on, size }: { on: boolean; size: SwitchSize }) {
  return size === "md" ? (
    <span className={cn("size-5 rounded-full bg-white shadow-sm transition-transform", on ? "translate-x-4" : "ring-1 ring-control")} />
  ) : (
    <span className={cn("absolute top-[3px] left-[3px] size-4 rounded-full transition-transform", on ? "translate-x-4 bg-primary-foreground" : "bg-card ring-1 ring-control")} />
  );
}

/** A plain on · off switch (no box around it). `label` = its name for a screen reader. */
export function Switch({ on, onChange, label, size = "md" }: { on: boolean; onChange: (on: boolean) => void; label: string; size?: SwitchSize }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      // The `after` box makes it 8px bigger each way to the finger. press-static: a switch answers with its knob, not by
      // shrinking (the small one used to, and jumped: its transition did not move scale).
      className={cn(
        trackClass(on, size, "input"),
        "press-static relative outline-none after:absolute after:-inset-2 focus-visible:ring-3 focus-visible:ring-focus"
      )}
    >
      <Knob on={on} size={size} />
    </button>
  );
}

/** The track and knob alone, for a bigger button that is the switch itself (a row with the switch's name and a note). */
export function SwitchTrack({ on, tone = "input" }: { on: boolean; tone?: SwitchTone }) {
  return (
    <span className={trackClass(on, "md", tone)}>
      <Knob on={on} size="md" />
    </span>
  );
}

