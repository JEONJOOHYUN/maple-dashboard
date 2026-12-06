import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A figure in the row of tiles at the top of a page (MVP · 길드 확인): a small grey label over what the page puts
 * under it. `accent` = the tile the row leads with: an orange edge on the same corners as the tiles beside it, and an
 * orange label. `labelClassName` adds to the label.
 */
export function StatTile({ label, accent, className, labelClassName, children }: { label: ReactNode; accent?: boolean; className?: string; labelClassName?: string; children: ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1 px-4 py-3.5", accent ? "rounded-[1rem] border border-primary bg-primary-soft" : "tile", className)}>
      <span className={cn("text-xs", accent ? "font-semibold text-primary-text" : "text-muted-foreground", labelClassName)}>{label}</span>
      {children}
    </div>
  );
}
