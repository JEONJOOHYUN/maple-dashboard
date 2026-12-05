"use client";

import { useEffect, useId, useState } from "react";
import { Info } from "lucide-react";
import { Segment } from "@/components/ev/ui";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { formatNumber, koreanUnits } from "@/lib/format";
import { FIRST_DAY, SHARD_FEE, dayHunt, pricesOfDay, yearOf, type HuntDay } from "@/lib/income/calc";
import { heldOf, overHeld, textOfMeso, type DayInput } from "@/lib/income/records";
import type { PricesNow } from "@/lib/income/server";
import { cn } from "@/lib/utils";
import { dayLabel, money, type Unit } from "./format";
import { eok } from "@/lib/format";
import { PickCapture, ShotView, nothingRead, useCapture } from "./capture";
import { DayPicker } from "./day-picker";
import { MarkText, MesoField, NOT_READ, NOT_SAVED, OVER_HELD, Problem, ShardField, fromCapture, useSend, type Marks } from "./parts";

const STEPS = ["메소 · 조각 비우기", "사냥", "끝나고 캡처"];
const LAST_STEP = STEPS.length - 1;
const ROW = "grid grid-cols-[88px_minmax(0,1fr)] items-center gap-2.5";
/** A day already kept is added to (a second hunt) or corrected; a day with nothing kept is simply recorded. */
type Mode = "add" | "fix";
/** The two results share one grid cell (see the result block). */
const RESULT = "col-start-1 row-start-1 flex flex-col gap-1";
const BIG = "font-num text-[34px] leading-[1.1] whitespace-nowrap text-primary-text sm:text-[40px]";
const MODES: { id: Mode; label: string }[] = [
  { id: "add", label: "더하기" },
  { id: "fix", label: "고치기" },
];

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
  onAdd,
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
  /** A second hunt of the day, added to what it keeps ("over" = the sum is more than a record holds). */
  onAdd: (input: DayInput) => Promise<boolean | "over">;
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

  // A kept day opens on 더하기: a second capture of the day is far more often a second hunt than a correction.
  const [modes, setModes] = useState<Record<string, Mode>>({});
  // The server found the day's sum over what a record holds (another device added meanwhile).
  const [tooMuch, setTooMuch] = useState(false);
  const mode: Mode = kept ? (modes[day] ?? "add") : "fix";
  const adding = mode === "add";
  // What was typed stays with its day and tab; 고치기 starts from the record, 더하기 from nothing. Nothing is typed
  // before the day's year is read: what was typed would stand in for the record that comes, and be saved over it.
  const slot = `${day}|${mode}`;
  const [typed, setTyped] = useState<Record<string, { meso: string; shards: string }>>({});
  // Past KST midnight with the page open, the panel that was on the old today moves on to the new one, unless
  // something was typed for the old day: those numbers belong to it and stay with it (the panel then names that
  // day's date instead of 오늘), never carried over to the new day.
  const [onToday, setOnToday] = useState(today);
  if (onToday !== today) {
    setOnToday(today);
    const typedThere = Object.entries(typed).some(([k, f]) => k.startsWith(`${onToday}|`) && !!(f.meso.trim() || f.shards.trim()));
    if (day === onToday && !typedThere) setDay(today);
  }
  const fields = typed[slot] ?? { meso: kept && !adding ? textOfMeso(kept.meso) : "", shards: kept && !adding ? String(kept.shards) : "" };
  // Which of the two came off a capture, for the day and tab on show: typing in a field makes it the person's own again.
  const [marked, setMarked] = useState<{ slot: string; marks: Marks }>({ slot, marks: {} });
  const marks = marked.slot === slot ? marked.marks : {};
  const setField = (name: "meso" | "shards") => (text: string) => {
    setTyped((t) => ({ ...t, [slot]: { ...fields, [name]: text } }));
    setMarked({ slot, marks: { ...marks, [name]: undefined } });
    setTooMuch(false);
  };
  const { busy, failed, send, clear } = useSend();
  // A capture fills the fields once the day's own record is known (before that they are locked). It belongs to the day
  // and tab it was taken on: a read still running when either changes is dropped, not poured into the other tab.
  const { shot, take } = useCapture((read) => {
    if (!ready) return;
    const next = fromCapture(read, fields);
    setTyped((t) => ({ ...t, [slot]: next.fields }));
    setMarked({ slot, marks: next.marks });
    setTooMuch(false);
  }, slot);
  const wasRead = marks.meso === "read" || marks.shards === "read";

  const held = heldOf(fields.meso, fields.shards);
  const { meso, shards } = held;
  // 더하기: the limits are on the day's sum.
  const keptMeso = kept?.meso ?? 0;
  const keptShards = kept?.shards ?? 0;
  const sumOver = overHeld(keptMeso + meso, keptShards + shards);
  const overMeso = held.overMeso || (adding && sumOver.overMeso);
  const overShards = held.overShards || (adding && sumOver.overShards);
  const over = overMeso || overShards || tooMuch;
  const empty = !fields.meso.trim() && !fields.shards.trim();
  // At the prices the record will be kept with (calc.ts pricesOfDay, the server's rule too): a kept past day its own,
  // today and a new day those in force now. dayHunt is the one reading of a day's money.
  const use = pricesOfDay(day, today, kept, { shardPrice: prices.shardPrice, fee: SHARD_FEE, wonPerEok: prices.wonPerEok });
  const priced = (m: number, s: number) => dayHunt({ meso: m, shards: s, ...use });
  const here = priced(meso, shards);
  // 더하기 shows the day at those same prices, as it will be kept.
  const before = priced(keptMeso, keptShards);
  const after = priced(keptMeso + meso, keptShards + shards);
  // What the day gains: the difference, so the three lines add up (원 is rounded on the sum, not on each part).
  const gain = { meso: after.meso - before.meso, won: after.won - before.won };
  const same = !adding && !!kept && kept.meso === meso && kept.shards === shards && kept.shardPrice === use.shardPrice && kept.fee === use.fee && kept.wonPerEok === use.wonPerEok;
  const nothing = adding && meso === 0 && shards === 0;
  const pick = (next: Mode) => {
    setModes((m) => ({ ...m, [day]: next }));
    setTooMuch(false);
    clear();
  };
  const save = async () => {
    // Over a limit: the button stays on and takes the focus to the field to fix (a11y audit 2026-12-05 #5).
    if (overMeso || overShards) return document.getElementById(overMeso ? mesoId : shardsId)?.focus();
    const input = { day, meso, shards };
    const ok = await send(async () => {
      if (!adding) return onSave(input);
      const got = await onAdd(input);
      setTooMuch(got === "over");
      return got === true;
    });
    if (!ok) return;
    // The record is what the fields start from now; 더하기 starts empty again for the next hunt.
    setTyped((t) => Object.fromEntries(Object.entries(t).filter(([k]) => !k.startsWith(`${day}|`))));
    setMarked({ slot, marks: {} });
  };
  const dayWord = day === today ? "오늘" : dayLabel(day, false);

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
              {nothingRead(shot) && <span className="text-xs text-pretty text-muted-foreground">{NOT_READ}</span>}
            </>
          ) : (
            <div className="flex flex-col items-center gap-1">
              <span className="text-[15px] font-bold">인벤토리 [기타] 탭 캡처를 Ctrl + V</span>
              <span className="text-xs text-muted-foreground">캡처는 이 브라우저에서만 읽음</span>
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
          결정석 · 경매장 정산은 캡처한 뒤에 받기
        </p>
      </div>

      <div className="flex min-w-0 flex-col gap-3.5 rounded-xl bg-muted p-5">
        {kept && <Segment label="기록 방식" value={mode} onChange={pick} options={MODES} />}
        <div className="flex min-h-8 items-center">
          <span className="text-xs font-semibold text-muted-foreground">{adding ? (wasRead ? "이번 사냥 · 읽은 값" : "이번 사냥 끝나고 들고 있는 것") : wasRead ? "읽은 값" : "끝나고 들고 있는 것"}</span>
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
        <div className="mt-auto grid border-t border-border pt-3.5">
          {/* With the two tabs, both results take the same cell and the one not on show is only hidden: the panel
              keeps the taller one's height, so switching tabs never moves what is below. */}
          {kept && (
            <div className={cn(RESULT, !adding && "invisible")} aria-hidden={!adding} inert={!adding}>
              <dl className="mb-1.5 flex flex-col gap-1 text-[13px] text-muted-foreground">
                <div className="flex justify-between gap-3">
                  <dt>{dayWord} 지금까지</dt>
                  <dd className="font-num">{money(before, unit)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>이번 사냥</dt>
                  <dd className="font-num">+ {money(gain, unit)}</dd>
                </div>
              </dl>
              <span className="text-xs font-semibold text-muted-foreground">더하면 {dayWord} 사냥 수익</span>
              <span className={BIG}>{money(after, unit)}</span>
            </div>
          )}
          <div className={cn(RESULT, adding && "invisible")} aria-hidden={adding} inert={adding}>
            <span className="text-xs font-semibold text-muted-foreground">{dayWord} 사냥 수익</span>
            <span className={BIG}>{money(here, unit)}</span>
            <span className="flex flex-col text-xs text-muted-foreground">
              <span>
                {koreanUnits(meso)} + 조각 {formatNumber(shards)}개 × {eok(use.shardPrice)} × {(100 - use.fee) / 100}
              </span>
              <span>
                = {koreanUnits(here.meso)} 메소 × 1억당 {formatNumber(use.wonPerEok)}원
              </span>
            </span>
          </div>
        </div>
        {over && <Problem id={overId}>{OVER_HELD}</Problem>}
        {failed && !tooMuch && <Problem>{NOT_SAVED}</Problem>}
        {stuck && (
          <Problem>
            {year}년 기록을 못 불러옴
            <Button variant="outline" size="sm" onClick={() => onNeed(year)}>
              다시 불러오기
            </Button>
          </Problem>
        )}
        <Button size="lg" className="h-11 text-[15px] font-bold" disabled={!!busy || !ready || empty || same || nothing} onClick={save}>
          {busy || (!ready && !stuck) ? <Spinner /> : adding ? `${dayWord} 기록에 더하기` : same ? "저장됨" : kept ? "고친 값으로 저장" : wasRead ? "확인하고 저장" : "저장"}
        </Button>
      </div>
    </section>
  );
}
