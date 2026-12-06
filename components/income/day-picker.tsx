"use client";

import { lazy, Suspense } from "react";
import { Button } from "@/components/ui/button";
import { useStandIn } from "./stand-in";

export type DayPickerProps = {
  day: string;
  first: string;
  today: string;
  /** The day has a record kept. */
  has: (day: string) => boolean;
  onPick: (day: string) => void;
  /** A month of this year is on show: its records are brought when they are not here (the dots need them). */
  onMonth: (year: number) => void;
};

export const DAY_PICKER_LABEL = "다른 날짜";

// The popover (Base UI Popover with floating-ui and its focus handling) and the calendar in it come in their own file,
// asked for when the button first shows: /income's first load does not carry them. Meanwhile a button that looks the
// same stands in its place and keeps a press (stand-in.ts).
const Working = lazy(() => import("./day-picker-popover"));

/**
 * "다른 날짜": the site's own small calendar in place of the browser's. Weeks start on Sunday; a day that has a
 * record carries a dot, today a ring; days before `first` and after `today` cannot be picked.
 */
export function DayPicker(props: DayPickerProps) {
  const { hand, props: standIn } = useStandIn();
  return (
    <Suspense
      fallback={
        <Button variant="outline" {...standIn}>
          {DAY_PICKER_LABEL}
        </Button>
      }
    >
      <Working {...props} hand={hand} />
    </Suspense>
  );
}
