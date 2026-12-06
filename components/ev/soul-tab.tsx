"use client";

import { useMemo, useState } from "react";
import { FindRow, FindToggle } from "@/components/ev/find";
import { count, eok, Label, LuckBox, NumberField, Panel, parseNum, ResultCard, Segment } from "@/components/ev/ui";
import { LUCK_LEVELS, percentileOf } from "@/lib/ev/luck";
import { SOUL_STAGES, soulPlan, tryChance } from "@/lib/ev/soul";
import { useSiteValues } from "@/components/site-values";
import { evPrices } from "@/lib/site-values/values";
import { Digits } from "@/components/ui/digits";
import { cn } from "@/lib/utils";

const stageLabel = (i: number) => (i === 0 ? "강화 전" : `${i}단계`);
const SOUL_COLS = "grid-cols-[minmax(0,1fr)_64px_84px_56px]";

export function SoulTab() {
  const [now, setNow] = useState(0);
  const [goal, setGoal] = useState(4);
  const [failText, setFailText] = useState("0");
  // Ether prices start from the site's (/admin); a cleared field counts at that price.
  const etherDefault = evPrices(useSiteValues()).etherEok;
  const [ether, setEther] = useState(() => etherDefault.map(String));

  const target = Math.max(goal, now + 1);
  const fails = Math.min(SOUL_STAGES[now].cap, Math.floor(parseNum(failText, 0)));
  // Not cheap: the cost distribution is built in 0.01억 buckets, 20–160 ms measured. Keyed on the typed prices (the
  // state array only changes on an edit), so a render that changes none of the four inputs reuses it.
  const plan = useMemo(
    () => soulPlan(now, target, fails, ether.map((t, i) => parseNum(t, etherDefault[i]))),
    [now, target, fails, ether, etherDefault]
  );
  const used = (i: number) => i >= now && i < target;

  return (
    <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Panel>
        <b className="text-[15px]">소울 증폭</b>
        <div className="flex flex-col gap-1.5">
          <Label>지금 단계</Label>
          <Segment
            label="지금 단계"
            value={String(now)}
            onChange={(v) => {
              setNow(Number(v));
              setFailText("0");
            }}
            options={[0, 1, 2, 3].map((i) => ({ id: String(i), label: stageLabel(i) }))}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>목표 단계</Label>
          <Segment
            label="목표 단계"
            value={String(target)}
            onChange={(v) => Number(v) > now && setGoal(Number(v))}
            options={[1, 2, 3, 4].map((i) => ({ id: String(i), label: `${i}단계`, disabled: i <= now }))}
          />
        </div>
        <label className="flex items-center justify-between gap-3">
          <span className="flex flex-col gap-0.5">
            <b className="text-[13px]">이미 실패한 횟수</b>
            <span className="text-[11px] text-pretty text-muted-foreground">
              {stageLabel(now)}에서 도전 중 · 지금 {Math.round(tryChance(now, fails) * 1000) / 10}% · {Math.max(0, SOUL_STAGES[now].cap - fails)}번 더 실패하면 확정
            </span>
          </span>
          <NumberField label="이미 실패한 횟수" value={failText} onChange={setFailText} suffix="번" inputClassName="w-16" />
        </label>
        <div className="flex flex-col gap-1.5">
          <Label>에테르 시세 (1개, 억 메소)</Label>
          <div className="grid grid-cols-4 gap-2">
            {ether.map((t, i) => (
              <label key={i} className={cn("flex flex-col gap-1 text-[11px] text-muted-foreground", !used(i) && "opacity-45")}>
                {i + 1}단계
                <NumberField
                  label={`${i + 1}단계 에테르 시세`}
                  value={t}
                  decimal
                  onChange={(v) => setEther((prev) => prev.map((x, k) => (k === i ? v : x)))}
                  inputClassName="w-full"
                />
              </label>
            ))}
          </div>
        </div>
      </Panel>

      <section className="flex min-w-0 flex-col gap-2">
        <ResultCard
          label={`${stageLabel(now)} → ${target}단계까지`}
          big={eok(plan.avgMeso)}
          unit="메소"
          side={`평균 ${count(plan.avgTries)}`}
          // One ether per try: an average count here repeated the side's number, so the foot says how a try is paid.
          foot="번마다 에테르 1개 + 강화비"
        />
        <div className="grid grid-cols-3 gap-2">
          {LUCK_LEVELS.map((l) => {
            const n = percentileOf(plan.dist, l.q);
            return <LuckBox key={l.q} label={l.label} value={eok(plan.costAt(l.q))} sub={`${n}번`} onPage />;
          })}
        </div>
        {plan.dist.length > 0 && (
          <FindToggle onPage>
            <FindRow finder={{ atShare: plan.costAt, shareAt: plan.shareAt, triesAt: (q) => percentileOf(plan.dist, q) }} />
          </FindToggle>
        )}
        {/* Narrower than 26rem (phones, the lg two-column layout at its narrowest) the stage takes a line of its own and
            the three numbers go under their headings: beside them the name had about 80px. */}
        <div className="@container overflow-hidden tile">
          <div className={cn("grid gap-2 px-4 py-2.5 text-[11px] text-muted-foreground", SOUL_COLS)}>
            <span>단계</span>
            <span className="text-right">처음 확률</span>
            <span className="text-right">천장</span>
            <span className="text-right">평균</span>
          </div>
          {SOUL_STAGES.map((s, i) => (
            <div key={i} className={cn("grid items-center gap-x-2 gap-y-1 border-t border-border px-4 py-2.5 text-[13px]", SOUL_COLS, used(i) ? "bg-primary-soft" : "opacity-55")}>
              <span className="col-span-full flex min-w-0 flex-col @min-[26rem]:col-span-1">
                <b>
                  {stageLabel(i)} → {i + 1}단계
                </b>
                <span className="text-[11px] text-muted-foreground">
                  실패마다 +{Math.round(s.step * 1000) / 10}%p · 강화비 {s.feeEok}억
                </span>
              </span>
              <span className="col-start-2 text-right font-num whitespace-nowrap @min-[26rem]:col-start-auto"><Digits>{Math.round(s.first * 1000) / 10}</Digits>%</span>
              <span className="text-right font-num whitespace-nowrap text-muted-foreground"><Digits>{s.cap}</Digits>번 실패 후</span>
              <b className="text-right font-num whitespace-nowrap"><Digits>{plan.stages[i].avgTries.toFixed(1)}</Digits>번</b>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
