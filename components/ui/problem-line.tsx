import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A line saying what went wrong and how to go on ("저장 못 함 → 잠시 뒤 다시"). It is read out as it appears (alert),
 * unless a field names it with `id` (aria-describedby), which reads it with the field instead.
 */
export function ProblemLine({ children, id, className }: { children: ReactNode; id?: string; className?: string }) {
  return (
    <p id={id} role={id ? undefined : "alert"} className={cn("text-[13px] font-semibold text-destructive", className)}>
      {children}
    </p>
  );
}

/** The words for a save that did not go through, the same on every page (and in Server Actions: lib/problem-words.ts). */
export { NOT_SAVED } from "@/lib/problem-words";
