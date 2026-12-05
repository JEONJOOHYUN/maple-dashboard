"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { Box, CaptureRead, Pixels } from "@/lib/income/capture";
import { cn } from "@/lib/utils";

/** A capture that was pasted or picked, and what was read off it. It stays in this browser: it is never sent anywhere. */
type Shot = { url: string; w: number; h: number; read: CaptureRead };

// A screenshot of several monitors side by side is well under this; anything larger is not a capture of the game.
const MOST_SIDE = 8000;

/** The picture's pixels as they were saved: no colour conversion, or nothing would match the game's colours. */
async function pixelsOf(file: Blob): Promise<Pixels | null> {
  try {
    const bitmap = await createImageBitmap(file, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    const { width: w, height: h } = bitmap;
    // Checked before a canvas of that size is made: a picture this large is turned away without being drawn.
    if (w > MOST_SIDE || h > MOST_SIDE) return bitmap.close(), null;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return bitmap.close(), null;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return { w, h, data: ctx.getImageData(0, 0, w, h).data };
  } catch {
    return null;
  }
}

// Ctrl + V of a picture goes to whichever panel opened last (a row being fixed, else the panel on top). Text pasted
// into a field is left alone.
const takers: ((file: File) => void)[] = [];
const onPaste = (e: ClipboardEvent) => {
  const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
  const take = takers.at(-1);
  if (!file || !take) return;
  e.preventDefault();
  take(file);
};

/**
 * `take` reads a picture and hands what it says to `onRead`; a picture pasted while this is the newest panel on the
 * page is taken too. The reader itself is fetched the first time a picture comes.
 *
 * `scope` is what the picture is for (the day being recorded). Reading takes a moment: a picture is dropped when a
 * newer one came, the scope changed (even there and back) or the panel went while it was read, so it never lands on
 * another day or over what was typed since.
 */
export function useCapture(onRead: (read: CaptureRead) => void, scope = "") {
  const [held, setHeld] = useState<{ scope: string; shot: Shot } | null>(null);
  const latest = useRef({ onRead, scope });
  useEffect(() => {
    latest.current = { onRead, scope };
  });
  const turn = useRef(0);
  useEffect(() => () => void turn.current++, [scope]);
  const take = useCallback(async (file: File | null | undefined) => {
    if (!file?.type.startsWith("image/")) return;
    const mine = ++turn.current;
    const from = latest.current.scope;
    // The reader is fetched while the picture is decoded (the first picture waits for both, not one after the other).
    const [pixels, { readCapture }] = await Promise.all([pixelsOf(file), import("@/lib/income/capture")]);
    if (mine !== turn.current) return;
    const read: CaptureRead = pixels ? readCapture(pixels) : { meso: null, shards: null, shardsSure: false, mesoBox: null, shardBoxes: [] };
    setHeld({ scope: from, shot: { url: URL.createObjectURL(file), w: pixels?.w ?? 0, h: pixels?.h ?? 0, read } });
    latest.current.onRead(read);
  }, []);
  useEffect(() => {
    takers.push(take);
    if (takers.length === 1) window.addEventListener("paste", onPaste);
    return () => {
      takers.splice(takers.indexOf(take), 1);
      if (takers.length === 0) window.removeEventListener("paste", onPaste);
    };
  }, [take]);
  // The picture before this one, and the last one when the panel goes, are let go of.
  useEffect(() => () => void (held && URL.revokeObjectURL(held.shot.url)), [held]);
  return { shot: held?.scope === scope ? held.shot : null, take };
}

/** Neither number came off the capture: it was enlarged, saved with loss, or is not of the inventory. */
export const nothingRead = (shot: Shot | null): boolean => !!shot && shot.read.meso === null && shot.read.shards === null;

/** A button that asks for a picture file. */
export function PickCapture({ onPick, size, children }: { onPick: (file: File | undefined) => void; size?: "sm"; children: ReactNode }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => (onPick(e.target.files?.[0]), (e.target.value = ""))} />
      <Button variant="outline" size={size} onClick={() => ref.current?.click()}>
        {children}
      </Button>
    </>
  );
}

const SHOT_HEIGHT = 260;
const RING = { read: "shadow-[0_0_0_2px_var(--color-emerald-500)]", check: "shadow-[0_0_0_2px_var(--color-amber-400)]" };

/** The capture with a ring where each number was looked for: green = read, yellow = look again. */
export function ShotView({ shot }: { shot: Shot }) {
  const { w, h, read } = shot;
  if (!w || !h) return <p className="text-[13px] text-muted-foreground">캡처 열기 실패 → 다시 붙여 넣기</p>;
  const ring = (b: Box, ok: boolean, key: string) => (
    <span
      key={key}
      className={cn("absolute rounded-[3px]", ok ? RING.read : RING.check)}
      style={{ left: `${(b.x / w) * 100}%`, top: `${(b.y / h) * 100}%`, width: `${(b.w / w) * 100}%`, height: `${(b.h / h) * 100}%` }}
    />
  );
  return (
    // Never larger than it was taken: a capture stretched is a capture blurred.
    <span className="relative block overflow-hidden rounded-lg" style={{ width: `min(100%, ${Math.min(w, Math.round((SHOT_HEIGHT * w) / h))}px)`, aspectRatio: `${w} / ${h}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL of the pasted capture */}
      <img src={shot.url} alt="붙여 넣은 캡처" className="absolute inset-0 size-full" />
      {read.mesoBox && ring(read.mesoBox, read.meso !== null, "meso")}
      {read.shardBoxes.map((b, i) => ring(b, read.shards !== null && read.shardsSure, `shard${i}`))}
    </span>
  );
}
