import type { ReactNode } from "react";

/** The small dotted notes under a form (what is kept where, the privacy page): `children` are its <li>s. */
export function NoteList({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-1 pl-[18px] text-xs leading-relaxed text-muted-foreground">{children}</ul>;
}
