"use client";

import { useState, type ComponentType } from "react";
import { flushSync } from "react-dom";
import { Image as ImageIcon } from "lucide-react";
import type { NoticeDialogProps } from "@/components/sunday/notice-dialog";
import { cn } from "@/lib/utils";

// The window (Base UI Dialog) comes in its own file, fetched when the pointer or the focus first reaches the button,
// or on a press: the home page and /sunday do not carry it on first load. The bundler hands back the same chunk to
// every later call.
const load = () => import("@/components/sunday/notice-dialog");

/**
 * "원본 그림": the picture of NEXON's Sunday notice itself, in a window (user, 2026-11-13). It has what the list of
 * benefits leaves out — the conditions under each one. The picture is long (876 × 2,379 on 2026-11-15, 800 KB), so
 * it is neither a thumbnail nor a hover preview: it opens on a press, at a width it can be read at, and scrolls.
 * It is NEXON's own address, asked for only when the window opens (never stored or resized by us).
 */
export function NoticeImage({ images, label, className, icon = true }: { images: string[]; label: string; className?: string; icon?: boolean }) {
  const [open, setOpen] = useState(false);
  // The window once its code is in; it then stays mounted (shut), as it always was before it was split off.
  const [Panel, setPanel] = useState<ComponentType<NoticeDialogProps> | null>(null);
  /** Starts fetching the window before it is pressed. A failed warm-up is not an error to show: a press asks again. */
  const warm = () => {
    if (!Panel) load().then((m) => setPanel(() => m.NoticeDialog), () => {});
  };
  /** One press opens it, even while its code is still on the way: the press waits for it instead of being lost. */
  const press = () => {
    if (Panel) return setOpen(true);
    load().then(
      (m) => {
        // Mounted shut first, then opened: a window that mounts already open skips its opening motion.
        flushSync(() => setPanel(() => m.NoticeDialog));
        setOpen(true);
      },
      () => {}
    );
  };
  if (images.length === 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={press}
        onPointerEnter={warm}
        // A touch has no hover: its press starts the fetch a moment before the click.
        onPointerDown={warm}
        onFocus={warm}
        className={cn("inline-flex items-center gap-1 rounded-sm font-semibold text-primary-text outline-none hover:underline focus-visible:ring-3 focus-visible:ring-focus", className)}
      >
        {icon && <ImageIcon className="size-3.5" aria-hidden="true" />}
        원본 그림
      </button>
      {Panel && <Panel images={images} label={label} open={open} onOpenChange={setOpen} />}
    </>
  );
}
