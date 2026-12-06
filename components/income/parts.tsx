"use client";

import { useCallback, useState, type ReactNode } from "react";
import { NumberField } from "@/components/ev/ui";
import { ProblemLine } from "@/components/ui/problem-line";
import type { CaptureRead } from "@/lib/income/capture";
import { mesoIsWhole, textOfMeso } from "@/lib/income/records";
import { cn } from "@/lib/utils";

// What the panels of 내 수익 share: the two fields of a record, the line a problem is told on, and how a button
// waits for the server.

const FIELD = "w-full";
const INPUT = "h-11 w-0 flex-1 text-lg";

/** How a field's number came off a capture: read, or not found there (look again). */
type Mark = "read" | "check";
export type Marks = { meso?: Mark; shards?: Mark };
/** `invalid` + `describedBy`: over its limit, with the id of the red line that says so (a11y audit 2026-12-05 #5). */
type Field = { value: string; onChange: (text: string) => void; disabled?: boolean; id?: string; mark?: Mark; invalid?: boolean; describedBy?: string };
const input = (mark?: Mark) => cn(INPUT, mark === "check" && "border-amber-400");

/** "· 읽음" / "· 확인" after a field's name. */
export function MarkText({ mark }: { mark?: Mark }) {
  if (!mark) return null;
  return <span className={cn("text-xs font-semibold", mark === "read" ? "text-emerald-800 dark:text-emerald-300" : "text-amber-800 dark:text-amber-300")}>{mark === "read" ? " · 읽음" : " · 확인"}</span>;
}

/** What a capture says, laid over what the two fields hold: a number that was not read leaves its field as it was. */
export function fromCapture(read: CaptureRead, fields: { meso: string; shards: string }): { fields: { meso: string; shards: string }; marks: Marks } {
  return {
    fields: { meso: read.meso === null ? fields.meso : textOfMeso(read.meso), shards: read.shards === null ? fields.shards : String(read.shards) },
    // A count that could be longer than what shows is filled in, and marked to be looked at.
    marks: { meso: read.meso === null ? "check" : "read", shards: read.shards !== null && read.shardsSure ? "read" : "check" },
  };
}
/**
 * Fifteen digits: a number above what a record holds (1조 is thirteen) stays whole, so it is told as too much
 * instead of being cut into a smaller one that would be kept.
 */
const MESO_CHARS = 15;

/** Meso held: 억, or the whole number pasted from the game (the unit after the field says which it is read as). */
export function MesoField({ value, onChange, disabled, id, mark, invalid, describedBy }: Field) {
  const whole = mesoIsWhole(value);
  return <NumberField id={id} value={value} onChange={onChange} disabled={disabled} most={MESO_CHARS} label={whole ? "메소" : "메소, 억"} suffix={whole ? "메소" : "억"} decimal placeholder="0" className={FIELD} inputClassName={input(mark)} invalid={invalid} describedBy={describedBy} />;
}

export function ShardField({ value, onChange, disabled, id, mark, invalid, describedBy }: Field) {
  return <NumberField id={id} value={value} onChange={onChange} disabled={disabled} label="솔 에르다 조각, 개" suffix="개" placeholder="0" className={FIELD} inputClassName={input(mark)} invalid={invalid} describedBy={describedBy} />;
}

export const OVER_HELD = "메소는 1조, 조각은 10만 개까지";
export { NOT_SAVED } from "@/components/ui/problem-line";
/** A capture with no number read, in the record panel and in a day being corrected. */
export const NOT_READ = "캡처에서 숫자를 못 읽음 → 게임 화면 그대로 찍은 캡처로 다시";

/**
 * One red line under the fields. With `id` it is about fields, which point at it with aria-describedby; without one
 * (a save, a read or a load that failed) it is an alert, read out when it shows up, as failures are on other pages.
 */
export function Problem({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <ProblemLine id={id} className="flex items-center justify-between gap-2">
      {children}
    </ProblemLine>
  );
}

/**
 * A button's call to the server: which one is on its way (`busy`), whether the last one failed, and `send`, which
 * answers whether it went through. One at a time: a second press while waiting does nothing.
 */
export function useSend<Name extends string = "save">() {
  const [busy, setBusy] = useState<Name | null>(null);
  const [failed, setFailed] = useState(false);
  const send = useCallback(
    async (call: () => Promise<boolean>, name = "save" as Name): Promise<boolean> => {
      setBusy(name);
      setFailed(false);
      const ok = await call();
      setBusy(null);
      setFailed(!ok);
      return ok;
    },
    []
  );
  return { busy, failed, send, clear: useCallback(() => setFailed(false), []) };
}
