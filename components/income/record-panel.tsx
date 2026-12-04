"use client";

import { useEffect, useId, useState } from "react";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { formatNumber, koreanUnits } from "@/lib/format";
import { FIRST_DAY, SHARD_FEE, huntMeso, wonOf, yearOf, type HuntDay } from "@/lib/income/calc";
import { heldOf, textOfMeso, type DayInput } from "@/lib/income/records";
import type { PricesNow } from "@/lib/income/server";
import { cn } from "@/lib/utils";
import { dayLabel, mesoShort, money, type Unit } from "./format";
import { PickCapture, ShotView, nothingRead, useCapture } from "./capture";
import { DayPicker } from "./day-picker";
import { MarkText, MesoField, NOT_SAVED, OVER_HELD, Problem, ShardField, fromCapture, useSend, type Marks } from "./parts";

const STEPS = ["메소 · 조각 비우기", "사냥", "끝나고 캡처"];
const LAST_STEP = STEPS.length - 1;
const ROW = "grid grid-cols-[88px_minmax(0,1fr)] items-center gap-2.5";

/** The top of the page: one day's record (today unless another day is chosen). */
export function RecordPanel({
  today,
  prices,
  unit,
  days,
  known,
  missed,
  onNeed,
  onSave,
}: {
  today: string;
  prices: PricesNow;
  unit: Unit;
  /** The kept records by day: choosing a kept day starts from what it has. */
  days: ReadonlyMap<string, HuntDay>;
  /** The day's record is on the page if it has one. A day of a year not read yet only looks empty: it is not saved over. */
  known: (day: string) => boolean;
  /** The years that could not be read. */
  missed: ReadonlySet<number>;
  /** A day of this year was chosen: its records are brought when they are not here. */
  onNeed: (year: number) => void;
  onSave: (input: DayInput) => Promise<boolean>;
}) {
  const [day, setDay] = useState(today);
  const mesoId = useId();
  const shardsId = useId();
  const overId = useId();
  const kept = days.get(day);
  const year = yearOf(day);
  const ready = known(day);
  const stuck = !ready && missed.has(year);
  useEffect(() => onNeed(year), [year, onNeed]);

  // What was typed for a day stays with that day; a kept day starts from its record. Nothing is typed before the
  // day's year is read: what was typed would stand in for the record that comes, and be saved over it.
  const [typed, setTyped] = useState<Record<string, { meso: string; shards: string }>>({});
  const fields = typed[day] ?? { meso: kept ? textOfMeso(kept.meso) : "", shards: kept ? String(kept.shards) : "" };
  // Which of the two came off a capture, for the day on show: typing in a field makes it the person's own again.
  const [marked, setMarked] = useState<{ day: string; marks: Marks }>({ day, marks: {} });
  const marks = marked.day === day ? marked.marks : {};
  const setField = (name: "meso" | "shards") => (text: string) => {
    setTyped((t) => ({ ...t, [day]: { ...fields, [name]: text } }));
    setMarked({ day, marks: { ...marks, [name]: undefined } });
  };
  const { busy, failed, send } = useSend();
  // A capture fills the fields once the day's own record is known (before that they are locked).
  const { shot, take } = useCapture((read) => {
    if (!ready) return;
    const next = fromCapture(read, fields);
    setTyped((t) => ({ ...t, [day]: next.fields }));
    setMarked({ day, marks: next.marks });
  }, day);
  const wasRead = marks.meso === "read" || marks.shards === "read";

  const { meso, shards, over, overMeso, overShards } = heldOf(fields.meso, fields.shards);
  const empty = !fields.meso.trim() && !fields.shards.trim();
  const total = huntMeso({ meso, shards, shardPrice: prices.shardPrice, fee: SHARD_FEE });
  const same = !!kept && kept.meso === meso && kept.shards === shards && kept.shardPrice === prices.shardPrice && kept.wonPerEok === prices.wonPerEok;
  const save = async () => {
    // Over a limit: the button stays on and takes the focus to the field to fix (a11y audit 2026-12-05 #5).
    if (over) return document.getElementById(overMeso ? mesoId : shardsId)?.focus();
    // The record is what the fields start from now.
    if (!(await send(() => onSave({ day, meso, shards })))) return;
    setTyped((t) => Object.fromEntries(Object.entries(t).filter(([d]) => d !== day)));
    setMarked({ day, marks: {} });
  };

  return (
    <section className="grid gap-2 tile p-2 md:grid-cols-2" aria-labelledby="income-record">
      <div className="flex min-w-0 flex-col gap-3.5 p-3">
        <div className="flex min-h-8 items-center justify-between gap-2">
          <h2 id="income-record" className="text-[17px] font-bold">
            {dayLabel(day)} 기록하기
          </h2>
          <DayPicker day={day} first={FIRST_DAY} today={today} has={(d) => days.has(d)} onPick={setDay} onMonth={onNeed} />
        </div>
        <ol className="grid grid-cols-3 gap-1.5">
          {STEPS.map((s, i) => (
            <li
              key={s}
              className={cn(
                "flex min-h-9 items-center gap-2 rounded-[10px] bg-muted px-2.5 py-1.5 text-[13px] leading-[1.3] font-semibold max-sm:justify-center max-sm:text-center",
                i === LAST_STEP ? "text-foreground shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--primary)_60%,transparent)]" : "text-muted-foreground"
              )}
            >
              <span className={cn("grid size-5 shrink-0 place-items-center rounded-full font-num text-[11px] max-sm:hidden", i === LAST_STEP ? "bg-primary text-primary-foreground" : "bg-card")}>{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
        <div className="flex min-h-[220px] flex-1 flex-col items-center justify-center gap-3 rounded-[14px] border-[1.5px] border-dashed border-primary/55 bg-primary/5 p-5 text-center">
          {shot ? (
            <>
              <ShotView shot={shot} />
              {nothingRead(shot) && <span className="text-xs text-pretty text-muted-foreground">숫자를 못 읽었어요 · 게임 화면 그대로 찍은 캡처만 읽어요</span>}
            </>
          ) : (
            <div className="flex flex-col items-center gap-1">
              <span className="text-[15px] font-bold">인벤토리 [기타] 탭 캡처를 Ctrl + V</span>
              <span className="text-xs text-muted-foreground">캡처는 이 브라우저에서만 읽어요</span>
            </div>
          )}
          <div className="flex gap-2">
            <PickCapture onPick={take}>{shot ? "다른 캡처" : "파일 올리기"}</PickCapture>
            <Button variant="outline" onClick={() => document.getElementById(mesoId)?.focus()}>
              직접 입력
            </Button>
          </div>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Info className="size-3.5 shrink-0" aria-hidden="true" />
          결정석 · 경매장 정산은 캡처한 뒤에 받아요
        </p>
      </div>

      <div className="flex min-w-0 flex-col gap-3.5 rounded-xl bg-muted p-5">
        <div className="flex min-h-8 items-center">
          <span className="text-xs font-semibold text-muted-foreground">{wasRead ? "읽은 값" : "끝나고 들고 있는 것"}</span>
        </div>
        <label className={ROW}>
          <span className="text-sm font-semibold">
            메소
            <MarkText mark={marks.meso} />
          </span>
          <MesoField id={mesoId} value={fields.meso} onChange={setField("meso")} disabled={!ready} mark={marks.meso} invalid={overMeso} describedBy={overMeso ? overId : undefined} />
        </label>
        <label className={ROW}>
          <span className="text-sm font-semibold">
            조각
            <MarkText mark={marks.shards} />
          </span>
          <ShardField id={shardsId} value={fields.shards} onChange={setField("shards")} disabled={!ready} mark={marks.shards} invalid={overShards} describedBy={overShards ? overId : undefined} />
        </label>
        <div className="mt-auto flex flex-col gap-1 border-t border-border pt-3.5">
          <span className="text-xs font-semibold text-muted-foreground">{day === today ? "오늘" : dayLabel(day, false)} 사냥 수익</span>
          <span className="font-num text-[34px] leading-[1.1] whitespace-nowrap text-primary-text sm:text-[40px]">{money({ meso: total, won: wonOf(total, prices.wonPerEok) }, unit)}</span>
          <span className="flex flex-col text-xs text-muted-foreground">
            <span>
              {koreanUnits(meso)} + 조각 {formatNumber(shards)}개 × {mesoShort(prices.shardPrice)} × {(100 - SHARD_FEE) / 100}
            </span>
            <span>
              = {koreanUnits(total)} 메소 × 1억당 {formatNumber(prices.wonPerEok)}원
            </span>
          </span>
        </div>
        {over && <Problem id={overId}>{OVER_HELD}</Problem>}
        {failed && <Problem>{NOT_SAVED}</Problem>}
        {stuck && (
          <Problem>
            {year}년 기록을 못 불러옴
            <Button variant="outline" size="sm" onClick={() => onNeed(year)}>
              다시
            </Button>
          </Problem>
        )}
        <Button size="lg" className="h-11 text-[15px] font-bold" disabled={!!busy || !ready || empty || same} onClick={save}>
          {busy || (!ready && !stuck) ? <Spinner /> : same ? "저장됨" : wasRead ? "확인하고 저장" : kept ? "다시 저장" : "저장"}
        </Button>
      </div>
    </section>
  );
}
