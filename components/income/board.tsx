"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { addIncomeDay, readIncomeYear, removeIncomeDay, saveIncomeDay, saveIncomePrices, syncIncomeBoss } from "@/app/income/actions";
import { Segment } from "@/components/ev/segment";
import { PageHeader } from "@/components/page-header";
import { Spinner } from "@/components/ui/spinner";
import { bossOf, dayTable, huntOf, keepsItsPrices, monthOf, pricesInForce, rangeSum, weekOf, yearOf, type BossSum, type HuntDay } from "@/lib/income/calc";
import type { DayInput, PriceInput } from "@/lib/income/records";
import type { IncomeOpen } from "@/lib/income/server";
import { useStored } from "@/lib/use-stored";
import { cn } from "@/lib/utils";
import { Calendar } from "./calendar";
import { dayLabel, money, type Unit } from "./format";
import { Journal } from "./journal";
import { PriceSettings } from "./price-settings";
import { RecordPanel } from "./record-panel";
import { useKstToday } from "./use-today";

const UNITS: { id: Unit; label: string }[] = [
  { id: "won", label: "원" },
  { id: "meso", label: "메소" },
];

const byDate = (a: { day: string }, b: { day: string }) => (a.day < b.day ? -1 : 1);
/** The list with the days from `from` to `to` replaced by `fresh` (what the server holds of them now), in date order. */
const withRange = <T extends { day: string }>(list: readonly T[], from: string, to: string, fresh: readonly T[]): T[] =>
  [...list.filter((d) => d.day < from || d.day > to), ...fresh].sort(byDate);
/** The earlier of two days, either of which may be missing. */
const earlier = (a: string | null, b: string | undefined): string | null => (a && b ? (a < b ? a : b) : (a ?? b ?? null));

/** A server call that did not get through (offline, a server error) is a failure like any other: the buttons come back. */
const reach = async <T,>(call: Promise<T>): Promise<T | "failed"> => {
  try {
    return await call;
  } catch {
    return "failed";
  }
};

const STAT = "flex min-w-0 flex-col gap-1 tile px-5 py-4";
const BOSS_NOTE = {
  checking: "보스 기록 확인 중…",
  ready: "보스 수익에서 보기 →",
  late: "방금 잡은 보스는 넥슨 자료가 갱신되면 들어옴 →",
  failed: "보스 기록을 못 불러옴 · 보스 수익에서 보기 →",
  unpicked: "보스 수익에서 캐릭터를 고르면 채워짐 →",
  unconnected: "API 키를 등록하면 채워짐 →",
};

/** One of the three numbers under the record panel. */
function Stat({ title, value, tone, children }: { title: string; value: ReactNode; tone?: string; children: ReactNode }) {
  return (
    <>
      <h2 className="text-xs font-semibold text-muted-foreground">{title}</h2>
      <span className={cn("flex items-center gap-2 font-num text-[22px] leading-tight whitespace-nowrap", tone)}>{value}</span>
      {children}
    </>
  );
}

export function Board({ data }: { data: IncomeOpen }) {
  // The page may stay open past midnight: "today" moves on with the KST day, not only with the server's answer.
  const today = useKstToday(data.today);
  const router = useRouter();
  const [unit, setUnit] = useStored<Unit>("income:unit", "won");
  const [hunt, setHunt] = useState<HuntDay[]>(data.days);
  const [boss, setBoss] = useState<BossSum[]>(data.boss);
  const [prices, setPrices] = useState(data.prices);

  /**
   * A server action's answer, for every button: true = it went through and `onOk` took what came back. A session
   * that ended in another tab goes back through the login to this page.
   */
  const answer = useCallback(
    async <T,>(call: Promise<T | "guest" | "failed">, onOk: (got: T) => void): Promise<boolean> => {
      const got = await reach(call);
      if (got === "guest") router.push("/login?next=/income");
      if (got === "guest" || got === "failed") return false;
      onOk(got);
      return true;
    },
    [router]
  );

  // The page opens with the days from `data.from` on; an earlier year comes whole when it is asked for.
  const [years, setYears] = useState<ReadonlySet<number>>(() => new Set());
  /** The years whose read failed: a day of one cannot be recorded until it is read. */
  const [missed, setMissed] = useState<ReadonlySet<number>>(() => new Set());
  // By year: two reads at once each clear only their own spinner.
  const [loading, setLoading] = useState<ReadonlySet<number>>(() => new Set());
  const asked = useRef(new Set<number>());
  /** The day's record, if it has one, is on the page (a day of a year not read yet only looks empty). */
  const known = useCallback((day: string) => day >= data.from || years.has(yearOf(day)), [data.from, years]);
  const loadYear = useCallback(
    async (year: number) => {
      if (asked.current.has(year)) return;
      asked.current.add(year);
      setLoading((had) => new Set(had).add(year));
      const ok = await answer(readIncomeYear(year), (got) => {
        setHunt((list) => withRange(list, got.from, got.to, got.days));
        setBoss((list) => withRange(list, got.from, got.to, got.boss));
        setYears((had) => new Set(had).add(year));
      });
      setLoading((had) => new Set([...had].filter((y) => y !== year)));
      if (!ok) asked.current.delete(year);
      setMissed((had) => (had.has(year) === !ok ? had : new Set(ok ? [...had].filter((y) => y !== year) : [...had, year])));
    },
    [answer]
  );
  /** Brings the year when it is not all here yet (the calendar shows it, or a day of it is about to be recorded). */
  const needYear = useCallback((year: number) => void (!known(`${year}-01-01`) && loadYear(year)), [known, loadYear]);

  // The boss money of the days since the last visit: asked of NEXON once the page is open (it can take seconds).
  const [bossState, setBossState] = useState<keyof typeof BOSS_NOTE>(data.connected ? "checking" : "unconnected");
  useEffect(() => {
    if (!data.connected) return;
    let live = true;
    answer(syncIncomeBoss(), (got) => {
      if (!live) return;
      if (got === "none") return setBossState("unpicked");
      const fresh = got.boss;
      if (fresh) setBoss((list) => withRange(list, data.from, data.to, fresh));
      setBossState(got.late ? "late" : "ready");
    }).then((ok) => live && !ok && setBossState("failed"));
    return () => void (live = false);
  }, [data.connected, data.from, data.to, answer]);

  const putDay = (day: string, next: HuntDay[]) => setHunt((list) => withRange(list, day, day, next));
  // The record panel and the list's correction save alike: a past day keeps its prices, today takes those in force.
  const save = (input: DayInput) => answer(saveIncomeDay(input, keepsItsPrices(input.day, today)), (got) => putDay(got.day, [got]));
  const add = async (input: DayInput) => {
    let over = false;
    const ok = await answer(addIncomeDay(input), (got) => (got === "over" ? (over = true) : putDay(got.day, [got])));
    return over ? ("over" as const) : ok;
  };
  const remove = (day: string) => answer(removeIncomeDay(day), () => putDay(day, []));
  const keepPrices = (input: PriceInput) => answer(saveIncomePrices(input), setPrices);

  const table = useMemo(() => dayTable(hunt, boss), [hunt, boss]);
  const byDay = useMemo(() => new Map(hunt.map((d) => [d.day, d])), [hunt]);
  const week = weekOf(today);
  const month = monthOf(today);
  const inWeek = useMemo(() => rangeSum(table, hunt, week, today), [table, hunt, week, today]);
  const inMonth = useMemo(() => rangeSum(table, hunt, `${month}-01`, today), [table, hunt, month, today]);
  const monthHunt = huntOf(inMonth.parts);
  const average = inMonth.huntDays ? { meso: Math.round(monthHunt.meso / inMonth.huntDays), won: Math.round(monthHunt.won / inMonth.huntDays) } : null;
  // The newest year with records that is not all on the page: what "이전 기록 더 보기" brings next.
  const firstHunt = earlier(data.firstHunt, hunt[0]?.day);
  let olderYear: number | null = null;
  if (firstHunt) for (let y = yearOf(data.from); y >= yearOf(firstHunt) && olderYear === null; y--) if (!known(`${y}-01-01`)) olderYear = y;

  return (
    <div className="flex flex-col gap-2">
      <PageHeader
        title="내 수익"
        pinAside
        aside={
          <div className="flex items-center gap-2">
            <PriceSettings prices={prices} onSave={keepPrices} />
            <Segment label="금액 단위" value={unit} onChange={setUnit} options={UNITS} className="w-[112px]" />
          </div>
        }
      />
      <RecordPanel today={today} prices={prices} unit={unit} days={byDay} known={known} missed={missed} onNeed={needYear} onSave={save} onAdd={add} />
      <div className="grid gap-2 sm:grid-cols-3">
        <section className={STAT}>
          <Stat title="이번 주 · 목 ~ 수" value={money(huntOf(inWeek.parts), unit)}>
            <span className="text-xs text-muted-foreground">
              {dayLabel(week, false)}부터 · {inWeek.huntDays}일 기록
            </span>
          </Stat>
        </section>
        <section className={STAT}>
          <Stat title="이번 달" value={money(monthHunt, unit)}>
            <span className="text-xs text-muted-foreground">{average ? `하루 평균 ${money(average, unit)} · ${inMonth.huntDays}일 기록` : "기록 없음"}</span>
          </Stat>
        </section>
        <Link href={bossState === "unconnected" ? "/me" : "/revenue"} className={cn(STAT, "group outline-none hover:shadow-[inset_0_0_0_1px_var(--input)] focus-visible:ring-3 focus-visible:ring-focus")}>
          <Stat
            title="이번 주 보스 수익 · 따로"
            tone="text-muted-foreground"
            value={
              <>
                {money(bossOf(inWeek.parts), unit)}
                {bossState === "checking" && <Spinner size={14} />}
              </>
            }
          >
            <span className="text-xs font-semibold text-muted-foreground group-hover:text-foreground">{BOSS_NOTE[bossState]}</span>
          </Stat>
        </Link>
      </div>
      <Calendar table={table} hunt={hunt} today={today} first={earlier(data.first, hunt[0]?.day)} unit={unit} onShow={needYear} />
      <Journal hunt={hunt} today={today} prices={pricesInForce(prices)} unit={unit} onSave={save} onRemove={remove} more={olderYear !== null ? { busy: loading.has(olderYear), load: () => void loadYear(olderYear) } : undefined} />
    </div>
  );
}
