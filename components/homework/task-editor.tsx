"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ChevronDown } from "lucide-react";
import { loadTasks, saveTasks } from "@/app/homework/actions";
import { Message } from "@/components/message";
import { DIFF_STYLE, focus } from "@/components/revenue/styles";
import { buttonVariants } from "@/components/ui/button";
import { NOT_SAVED } from "@/components/ui/problem-line";
import { SoftButton } from "@/components/ui/soft-button";
import { Spinner } from "@/components/ui/spinner";
import { useTabWiring } from "@/components/ui/tab-wiring";
import { ViewTabs } from "@/components/ui/view-tabs";
import type { Picks } from "@/lib/homework/picks";
import type { TaskEditor as Loaded } from "@/lib/homework/server";
import type { TaskRow, TaskSection, TaskTab } from "@/lib/homework/task-list";
import { cn } from "@/lib/utils";

const TABS: { id: TaskTab; label: string }[] = [
  // The in-game edit windows' names (DAILY · WEEKLY · BOSS): these tabs pick a kind of homework, not a span of time.
  { id: "daily", label: "일일" },
  { id: "weekly", label: "주간" },
  { id: "boss", label: "보스" },
];
const SCOPE = { world: "월드", account: "넥슨ID", character: "캐릭터" } as const;
/** Sections that open folded: the daily bosses, which few people count. Every section folds and opens. */
const FOLDED = ["bossDaily"];
/** The weekly boss section, which says how many are picked against the game's weekly clear limit. */
const WEEKLY = "bossWeekly";

const checkbox = "size-[18px] shrink-0 accent-primary";

type Value = boolean | string;
const isOn = (v: Value) => v === true || (typeof v === "string" && v !== "");

/** A small mark on a row that differs from the in-game scheduler. */
function Changed({ on }: { on: boolean }) {
  return on ? <span className="shrink-0 rounded-full px-1.5 text-[11px] leading-5 font-bold text-primary-text ring-1 ring-primary/45 ring-inset">바꿈</span> : null;
}

/**
 * "숙제 고르기": one character's homework as the in-game scheduler's edit windows list it, to count rows the game does
 * not have registered or leave out rows it does. Loaded when it opens (the rows come from the server, worked out
 * from the kept scheduler answer: no call to NEXON). `onClose` takes the sheet back to the character's homework.
 */
export default function TaskEditor({ ocid, name, limit, onClose }: { ocid: string; name: string; limit: number; onClose: () => void }) {
  const [loaded, setLoaded] = useState<Loaded | null | "failed">(null);
  const [tab, setTab] = useState<TaskTab>("daily");
  const tabs = useTabWiring<TaskTab>();
  // What the member changed here, by row; a row not in it shows what is kept (the member's earlier pick, else the game).
  const [chosen, setChosen] = useState<Picks>({});
  const [shut, setShut] = useState(() => new Set(FOLDED));
  const [saving, startSaving] = useTransition();
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let live = true;
    loadTasks(ocid).then(
      (got) => live && setLoaded(got ?? "failed"),
      () => live && setLoaded("failed")
    );
    return () => void (live = false);
  }, [ocid]);
  // Into the editor once it shows: the button that opened it is gone.
  useEffect(() => heading.current?.focus(), [loaded]);

  const rows = useMemo(() => (loaded && loaded !== "failed" ? Object.values(loaded.list).flatMap((s) => s.flatMap((x) => x.rows)) : []), [loaded]);
  if (loaded === null)
    return (
      <div className="grid flex-1 place-items-center" role="status" aria-label="숙제 목록 불러오는 중">
        <Spinner />
      </div>
    );
  if (loaded === "failed")
    return (
      <div className="p-4">
        <Message title="숙제 목록을 불러오지 못함" sub="잠시 뒤 다시" live="alert">
          <button type="button" onClick={onClose} className={cn(buttonVariants({ variant: "outline" }), "mt-2 h-10 px-4")}>
            숙제로 돌아가기
          </button>
        </Message>
      </div>
    );

  const valueOf = (r: TaskRow): Value => chosen[r.key] ?? loaded.picks[r.key] ?? r.game;
  const set = (patch: Picks) => {
    setFailed(false);
    setChosen((c) => ({ ...c, ...patch }));
  };
  const changed = rows.filter((r) => valueOf(r) !== r.game);
  const save = () =>
    startSaving(async () => {
      // A failed request (the network, a new deploy) is "not saved" here, not the page's error screen.
      // Only the rows changed here: the server lays them over the picks as they are then (another tab may have saved).
      const ok = await saveTasks(ocid, chosen).catch(() => false);
      if (ok) onClose();
      else setFailed(true);
    });
  const fold = (id: string) =>
    setShut((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="flex min-h-0 flex-1 flex-col" inert={saving}>
      <div className="flex flex-col gap-2 px-3 pt-3 lg:px-4">
        <h2 ref={heading} tabIndex={-1} className="px-1 text-sm font-bold outline-none">
          {name} · 숙제 고르기 <span className="font-normal text-muted-foreground">켠 것만 셈 · 게임 스케줄러는 그대로</span>
        </h2>
        <ViewTabs label="숙제 묶음" views={TABS} value={tab} onChange={setTab} wiring={tabs} />
      </div>
      <div {...tabs.panel(tab)} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 lg:p-4">
        <div className="flex flex-col gap-2">
          {loaded.list[tab].map((s) => (
            <Section key={s.id} section={s} open={!shut.has(s.id)} onFold={() => fold(s.id)} valueOf={valueOf} set={set} limit={s.id === WEEKLY ? limit : 0} />
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border bg-card px-4 py-3 lg:px-5">
        <span role="status" className={cn("text-[13px]", failed ? "font-semibold text-destructive" : "text-muted-foreground")}>
          {failed ? (
            NOT_SAVED
          ) : (
            <>
              게임과 다른 것 <b className="font-num text-foreground">{changed.length}</b>개
            </>
          )}
        </span>
        <SoftButton type="button" disabled={!changed.length} onClick={() => set(Object.fromEntries(rows.map((r) => [r.key, r.game])))} className={cn("h-10 rounded-lg px-2 text-[13px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-50", focus)}>
          게임 등록대로
        </SoftButton>
        <div className="ml-auto flex gap-2 max-sm:w-full">
          <button type="button" onClick={onClose} className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4 max-sm:flex-1")}>
            취소
          </button>
          <SoftButton type="button" onClick={save} disabled={saving} className={cn(buttonVariants(), "h-11 gap-2 px-5 font-bold max-sm:flex-[2]")}>
            {saving && <Spinner size={15} />}
            {saving ? "저장 중…" : "숙제 목록 저장"}
          </SoftButton>
        </div>
      </div>
    </div>
  );
}

/** One section of a tab (컨텐츠 · 일일 퀘스트 · 일간 · 주간 …): a head that folds it, then its rows. */
function Section({ section: s, open, onFold, valueOf, set, limit }: { section: TaskSection; open: boolean; onFold: () => void; valueOf: (r: TaskRow) => Value; set: (p: Picks) => void; limit: number }) {
  const on = s.rows.filter((r) => isOn(valueOf(r))).length;
  const boss = !!s.rows[0]?.diffs;
  const all = !boss && on === s.rows.length;
  const body = `task-section-${s.id}`;
  return (
    <section aria-label={s.title} className="flex flex-col gap-0.5">
      <div className="flex min-h-11 items-center gap-2.5 rounded-[10px] bg-muted/70 px-3">
        {!boss && <input type="checkbox" checked={all} onChange={() => set(Object.fromEntries(s.rows.map((r) => [r.key, !all])))} aria-label={`${s.title} 모두 ${all ? "끄기" : "켜기"}`} className={checkbox} />}
        <b className="text-sm">{s.title}</b>
        <span className="font-num text-xs text-muted-foreground">{boss ? `${on}개 고름` : `${on} / ${s.rows.length}`}</span>
        {limit > 0 && (
          <span className={cn("ml-auto text-[13px] font-bold whitespace-nowrap", on > limit && "text-destructive")}>
            주간 처치 제한 <span className="font-num">{on} / {limit}</span>
          </span>
        )}
        <button type="button" aria-expanded={open} aria-controls={body} onClick={onFold} className={cn("-mr-1.5 inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[13px] font-semibold hover:bg-background", !limit && "ml-auto", focus)}>
          {open ? "접기" : `${s.rows.length}개 펼치기`}
          <ChevronDown className={cn("size-4 transition-[rotate] duration-200", open && "rotate-180")} aria-hidden="true" />
        </button>
      </div>
      {open && (
        <ul id={body} className="flex flex-col gap-0.5">
          {s.rows.map((r) => (
            <li key={r.key}>{r.diffs ? <BossRow row={r} value={valueOf(r)} set={set} /> : <ContentRow row={r} value={valueOf(r)} set={set} />}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

const rowBase = "flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl px-3";

function ContentRow({ row: r, value, set }: { row: TaskRow; value: Value; set: (p: Picks) => void }) {
  const on = value === true;
  return (
    <label className={cn(rowBase, "cursor-pointer", on && "bg-primary-soft")}>
      <input type="checkbox" checked={on} onChange={() => set({ [r.key]: !on })} className={checkbox} />
      <span className={cn("min-w-0 flex-1 text-sm", on && "font-semibold")}>{r.name}</span>
      <Changed on={value !== r.game} />
      {r.scope && <span className="shrink-0 rounded-full bg-muted px-2 text-[11px] leading-[22px] font-semibold whitespace-nowrap text-muted-foreground">{SCOPE[r.scope]}</span>}
      {r.level !== undefined && <span className="w-[52px] shrink-0 text-right font-num text-xs text-muted-foreground">Lv. {r.level}</span>}
    </label>
  );
}

/** A boss with one button per difficulty: one at a time, pressed again = none (as the in-game window has it). */
function BossRow({ row: r, value, set }: { row: TaskRow; value: Value; set: (p: Picks) => void }) {
  return (
    <div className={cn(rowBase, "flex-wrap gap-y-1.5 py-1.5", isOn(value) && "bg-primary-soft")}>
      <span className={cn("flex min-w-0 flex-[1_1_9rem] items-center gap-1.5 text-sm", isOn(value) ? "font-bold" : "font-medium")}>
        <span className="min-w-0">{r.name}</span>
        {r.level !== undefined && <span className="shrink-0 font-num text-xs font-normal text-muted-foreground">Lv. {r.level}</span>}
        <Changed on={value !== r.game} />
      </span>
      <span role="group" aria-label={`${r.name} 난이도`} className="ml-auto flex shrink-0 gap-1">
        {r.diffs?.map((d) => {
          const picked = value === d.id;
          return (
            <button
              key={d.id}
              type="button"
              aria-pressed={picked}
              aria-label={`${r.name} ${d.label}`}
              onClick={() => set({ [r.key]: picked ? "" : d.id })}
              style={picked ? DIFF_STYLE[d.label] : undefined}
              // The picked one also gets a ring: some difficulty colours (카오스) sit close to the page in the dark theme.
              className={cn("h-8 min-w-[52px] rounded-full px-2.5 text-xs font-bold whitespace-nowrap", focus, picked ? "ring-2 ring-primary" : "tile-edge bg-background text-muted-foreground hover:text-foreground")}
            >
              {d.label}
            </button>
          );
        })}
      </span>
    </div>
  );
}
