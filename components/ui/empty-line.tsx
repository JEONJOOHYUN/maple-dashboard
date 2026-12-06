import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The one line a list, a board or a result shows when there is nothing in it ("해당 기록 없음"). Every page had its own
 * copy of the same words' look; `className` adds what a place needs on top (a top rule, a dashed box, more room).
 */
export function EmptyLine({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("py-6 text-center text-[13px] text-muted-foreground", className)}>{children}</p>;
}
