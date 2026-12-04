"use client";

import { useRef } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BELOW, FieldFace, fieldProps, NONE, type MenuSelectProps } from "@/components/ui/menu-select";
import { cn } from "@/lib/utils";

// The working half of MenuSelect, loaded on its own (see menu-select.tsx).
export default function MenuSelectMenu(props: MenuSelectProps) {
  const { value, onChange, options, menuClassName } = props;
  const key = (v: string) => v || NONE;
  // Opened with the keyboard, the menu puts the focus on its first item (or its last, with ↑). That first focus is
  // passed on to the picked item, as a select opens on its value; the menu takes a focused item as the highlighted one.
  const toPicked = useRef(false);
  return (
    <DropdownMenu onOpenChange={(open, { event }) => void (toPicked.current = open && (event instanceof KeyboardEvent || (event as MouseEvent).detail === 0))}>
      <DropdownMenuTrigger {...fieldProps(props)}>
        <FieldFace {...props} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        collisionAvoidance={BELOW}
        className={cn("max-h-[min(20rem,var(--available-height))] w-auto min-w-(--anchor-width)", menuClassName)}
        onFocus={(e) => {
          if (!toPicked.current || e.target === e.currentTarget) return;
          toPicked.current = false;
          e.currentTarget.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
        }}
      >
        <DropdownMenuRadioGroup value={key(value)} onValueChange={(next) => onChange(next === NONE ? "" : String(next))}>
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={key(o.value)} closeOnClick>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
