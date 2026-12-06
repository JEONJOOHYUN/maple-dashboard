"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ListChecks } from "lucide-react";
import { Bar, Mark, countOf, type Group } from "@/components/homework/board";
import { SheetHead } from "@/components/revenue/sheet-head";
import { DIFF_STYLE, chip, focus, sheetPanel } from "@/components/revenue/styles";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { SoftButton } from "@/components/ui/soft-button";
import { Spinner } from "@/components/ui/spinner";
import { useFocusAfter } from "@/components/ui/focus-after";
import type { Item } from "@/lib/homework/model";
import type { BoardData, Card } from "@/lib/homework/server";
import { cn } from "@/lib/utils";

// The sheet of a character, loaded on its own the first time a card is pressed (see board.tsx): the page does not
// carry it, nor the dialog code behind it.

// "숙제 고르기" is fetched when it is first opened: the sheet itself does not carry it.
const TaskEditor = dynamic(() => import("@/components/homework/task-editor"), {
  loading: () => (
    <div className="grid flex-1 place-items-center">
      <Spinner />
    </div>
  ),
});

/** What is left first, in the scheduler's order within each half. */
const leftFirst = (items: Item[]) => [...items].sort((a, b) => Number(a.done) - Number(b.done));

/** The homework of the sheet as rows, what is left first; `two` = two columns once the sheet has the room. */
function Lines({ items, two }: { items: Item[]; two?: boolean }) {
  if (!items.length) return <p className="px-1 text-xs text-muted-foreground">등록한 것 없음</p>;
  return (
    <ul className={cn("grid gap-1", two && "@md:grid-cols-2 @md:gap-x-2")}>
      {leftFirst(items).map((it) => (
        <li key={`${it.name}|${it.diff ?? ""}`} className={cn("flex min-h-9 min-w-0 items-center gap-2 rounded-lg px-2.5 text-[13px]", it.done ? "text-muted-foreground" : "bg-primary-soft font-semibold")}>
          {it.diff && (
            <span className={chip} style={DIFF_STYLE[it.diff]}>
              {it.diff}
            </span>
          )}
          <span className="min-w-0 flex-1 truncate" data-tip={it.name}>
            {it.name}
            {it.done && it.progress && <span className="ml-1.5 font-num text-xs">{it.progress}</span>}
          </span>
          <Mark item={it} />
        </li>
      ))}
    </ul>
  );
}

const box = "flex min-w-0 flex-col gap-2.5 rounded-[14px] tile-edge bg-background p-3.5";
const SUB = "px-1 text-xs font-bold text-muted-foreground";

/** The title line of a box of the sheet, with the bar of what is done under it. */
function BoxHead({ title, note, done, total }: { title: string; note: React.ReactNode; done: number; total: number }) {
  return (
    <>
      <div className="flex items-baseline gap-2 px-1">
        <b className="shrink-0 text-sm">{title}</b>
        <span className="min-w-0 truncate text-xs text-muted-foreground">{note}</span>
        {total > 0 && <span className="ml-auto shrink-0 font-num text-sm font-bold">{countOf(done, total)}</span>}
      </div>
      {total > 0 && (
        <div className="px-1">
          <Bar done={done} total={total} label={title} />
        </div>
      )}
    </>
  );
}

/** A titled list of the sheet: 계정 숙제 · 일일 · 주간. */
function Box({ title, note, items, two }: { title: string; note: string; items: Item[]; two?: boolean }) {
  return (
    <section className={box}>
      <BoxHead title={title} note={note} done={items.filter((i) => i.done).length} total={items.length} />
      <Lines items={items} two={two} />
    </section>
  );
}

/** The bosses of the sheet: monthly first, then the week's, as the in-game scheduler lists them. */
function BossBox({ card }: { card: Card }) {
  const { bosses, monthly } = card.hw;
  return (
    <section className={box}>
      <BoxHead
        title="보스"
        note={
          card.limit > 0 && (
            <>
              주간 처치 제한{" "}
              <span className="font-num font-bold text-foreground">
                {card.clears} / {card.limit}
              </span>
            </>
          )
        }
        done={bosses.done}
        total={bosses.total}
      />
      <span className={SUB}>월간</span>
      <Lines items={monthly.items} two />
      <span className={SUB}>주간</span>
      <Lines items={bosses.items} two />
    </section>
  );
}

/**
 * A character's scheduler in a side sheet, stepping through the characters of `group`. Mounted from the first press
 * on and kept, so it leaves with its closing motion and later opens straight away.
 */
export default function CharSheet({
  open,
  onOpenChange,
  sheet,
  index,
  count,
  onStep,
  group,
  daily,
  faces,
  finalFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The character on show; it stays after closing, so the sheet keeps its content while it leaves. */
  sheet: Card | null;
  index: number;
  count: number;
  onStep: (step: number) => void;
  group: Group | undefined;
  daily: BoardData["daily"];
  faces: Record<string, string>;
  finalFocus: () => HTMLElement | true;
}) {
  // The first press mounts this while the sheet is already asked to be open: given open on its first render, the sheet
  // would show without its entering motion (Base UI only marks the start of an opening it sees happen). Closed for
  // the first frame, then as asked.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setArmed(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  // The sheet shows "숙제 고르기" of its character instead of the homework.
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const focusAfter = useFocusAfter();
  const closeEditor = useCallback(() => {
    setEditing(false);
    focusAfter(() => editButton.current);
  }, [focusAfter]);

  return (
    <Sheet
      open={open && armed}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setEditing(false);
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        // Back to the card of the character on show, which prev / next may have changed.
        finalFocus={finalFocus}
        className={sheetPanel}
        data-clarity-mask="true"
      >
        {sheet && (
          <>
            <SheetHead
              face={faces[sheet.ocid]}
              name={sheet.name}
              index={index}
              // While picking, the sheet stays on its character: stepping would drop what is not saved.
              count={editing ? 1 : count}
              onStep={onStep}
              action={
                !editing && (
                  <SoftButton ref={editButton} type="button" onClick={() => setEditing(true)} data-tip="숙제 고르기" className={cn("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground", focus)}>
                    <ListChecks className="size-[18px]" aria-hidden="true" />
                    <span className="max-sm:sr-only">숙제 고르기</span>
                  </SoftButton>
                )
              }
            >
              {/* On a phone the head has room for one fact: what is left. */}
              <span className="hidden sm:inline">
                Lv.{sheet.level} · {sheet.job} ·{" "}
              </span>
              {sheet.hw.left ? (
                <>
                  남은 숙제 <span className="font-num font-bold text-primary-text">{sheet.hw.left}</span>
                </>
              ) : (
                "숙제 다 끝남"
              )}
            </SheetHead>
            {editing ? (
              <TaskEditor key={sheet.ocid} ocid={sheet.ocid} name={sheet.name} limit={sheet.limit} onClose={closeEditor} />
            ) : (
              <div className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 lg:p-4">
                <div className="flex flex-col gap-2">
                  {group && group.items.length > 0 && <Box title="계정 숙제" note={`${group.name} · 어느 캐릭터로 하든 같이 끝남`} items={group.items} two />}
                  {/* The two halves stretch to one height, whatever each holds. */}
                  <div className="grid gap-2 @md:grid-cols-2">
                    <Box title="일일" note={`${daily.hours}시간 ${daily.minutes}분 뒤 초기화`} items={sheet.hw.today.items} />
                    <Box title="주간" note="목요일 0시 초기화" items={sheet.hw.week.items} />
                  </div>
                  <BossBox card={sheet} />
                </div>
              </div>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
