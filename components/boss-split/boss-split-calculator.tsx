"use client";

import { useMemo, useState } from "react";
import { Check, Copy, ImageIcon, Info, Plus, X } from "lucide-react";
import { Digits } from "@/components/ui/digits";
import { Reveal } from "@/components/ui/reveal";
import { Spinner } from "@/components/ui/spinner";
import { SwapLabel, UNSEEN_STILL } from "@/components/ui/swap-icon";
import { PageHeader } from "@/components/page-header";
import { AUCTION_FEE_OPTIONS, MESO_MARKET_FEE_RATE, computeBossSplit, wholeMeso, type AuctionFee, type HandOut } from "@/lib/boss-split/boss-split-math";
import { formatKoreanMeso, formatNumber } from "@/lib/format";
import { handleMesoInput } from "@/lib/meso-input";
import { copyImage as copyImageBlob, type ImageCopyResult } from "@/lib/canvas-image";
import { copyWhole, useFlash } from "@/lib/clipboard";
import { cn } from "@/lib/utils";
import { SteadyText } from "@/components/ui/steady-text";
import { SoftButton } from "@/components/ui/soft-button";
import { NumberField, parseNum } from "@/components/ev/ui";
import { useStored } from "@/lib/use-stored";
import { useDropFocus } from "@/components/ui/focus-after";
import { pickWithArrows, tabStop } from "@/components/ui/roving";

const COUNT_OPTIONS = [2, 3, 4, 5, 6] as const;
const MAX_MEMBERS = 6;
const DEFAULT_NAMES = ["파티장", "파티원 1", "파티원 2", "파티원 3", "파티원 4", "파티원 5"];
// Cards per row by party size: 4 people read better as 2x2 than 3+1.
// 5 people use half-width tracks (each card spans 2) so the short last row can sit in the middle.
const GRID_COLS: Record<number, string> = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-2",
  5: "sm:grid-cols-4 lg:grid-cols-6",
  6: "sm:grid-cols-2 lg:grid-cols-3",
};
// 5 people: 2 + 2 + 1 on tablets and 3 + 2 on desktop, last row centered.
const FIVE_CARD: Record<number, string> = {
  3: "lg:col-start-2",
  4: "sm:col-start-2 lg:col-start-auto",
};
// Percent inputs share the full width; small screens wrap to 2-3 per row.
const PERCENT_COLS: Record<number, string> = {
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-4",
  5: "grid-cols-3 sm:grid-cols-5",
  6: "grid-cols-3 sm:grid-cols-6",
};
const NOTE = "파티원 금액 = 받는 사람이 다시 낼 수수료 포함";
const MARKET_PCT = MESO_MARKET_FEE_RATE * 100;
/** Where the 1 % of the meso market goes, by where the leader hands out (shown under the cards and in the picture). */
const CROSS_NOTE: Record<HandOut, string> = {
  theirs: `다른 서버 = 메소마켓에 팔아 그 서버에서 건넴 · ${MARKET_PCT}%는 모두 비율대로 나눠 냄`,
  mine: `다른 서버 = 내 서버에서 건네고 그 사람이 바꿔 감 · ${MARKET_PCT}%는 모두 비율대로 나눠 냄`,
};
const HAND_OUT: { id: HandOut; label: string }[] = [
  { id: "mine", label: "내 서버에서 분배" },
  { id: "theirs", label: "다른 서버에서 분배" },
];

/**
 * Two choices side by side, the picked one filled (a member's server, the leader's hand-out). A group of radios as the
 * other segments are: one stop for Tab, the arrows move to the other choice and pick it.
 */
function TwoWay<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  const stop = tabStop(options.map((o) => o.id), value);
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={pickWithArrows} className="grid w-full max-w-60 grid-cols-2 gap-0.5 rounded-xl bg-muted p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          tabIndex={o.id === stop ? 0 : -1}
          onClick={() => onChange(o.id)}
          className={cn(
            // The `after` box makes the 32px option as tall as its 40px track to the finger. In a narrow card (three to a
            // row near 640px, about 70px an option) a long label wraps instead of running into the other (Codex review).
            "relative min-h-8 rounded-lg px-1 py-1 text-xs leading-tight text-balance transition-[background-color,color,scale] outline-none after:absolute after:inset-x-0 after:-inset-y-1 focus-visible:ring-3 focus-visible:ring-focus active:scale-[0.96]",
            value === o.id ? "bg-primary font-bold text-primary-foreground" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
const SERVERS: { id: "same" | "other"; label: string }[] = [
  { id: "same", label: "같은 서버" },
  { id: "other", label: "다른 서버" },
];

type Item = { id: string; grossMeso: number };
type ImageState = "idle" | "working" | "copied" | "saved" | "error";
const IMAGE_LABEL: Record<ImageState, string> = {
  idle: "이미지 복사",
  working: "이미지 만드는 중…",
  copied: "이미지 복사됨",
  saved: "복사 불가 · 파일로 저장",
  error: "이미지 만들기 실패",
};
const IMAGE_STATES = Object.keys(IMAGE_LABEL) as ImageState[];

function createItem(): Item {
  return { id: crypto.randomUUID(), grossMeso: 0 };
}

/** Whole-number percentages that add up to 100 (the first members take the remainder), as the fields hold them. */
function evenPercents(count: number): string[] {
  const base = Math.floor(100 / count);
  return Array.from({ length: count }, (_, i) => String(base + (i < 100 - base * count ? 1 : 0)));
}

/**
 * The choices kept in this browser: party size, fee, split mode and the custom percentages that belong to it (the
 * sale prices are not kept). The percentages are the fields' text, read with parseNum when the shares are worked out.
 */
type SplitMode = "equal" | "custom";
type Settings = { count: number; fee: AuctionFee; mode: SplitMode; percents: string[]; handOut: HandOut };
const DEFAULT_SETTINGS: Settings = { count: 2, fee: AUCTION_FEE_OPTIONS[0], mode: "equal", percents: ["50", "50", "0", "0", "0", "0"], handOut: "theirs" };
const PERCENT_TEXT = /^[0-9.,]{0,12}$/;
/** What is stored, checked field by field: a value edited by hand or left by an older version falls back to the default. */
function cleanSettings(raw: unknown): Settings {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const count = COUNT_OPTIONS.find((n) => n === r.count) ?? DEFAULT_SETTINGS.count;
  const fee = AUCTION_FEE_OPTIONS.find((f) => f === r.fee) ?? DEFAULT_SETTINGS.fee;
  const mode: SplitMode = r.mode === "custom" ? "custom" : "equal";
  const percents =
    Array.isArray(r.percents) && r.percents.length === MAX_MEMBERS && r.percents.every((t) => typeof t === "string" && PERCENT_TEXT.test(t))
      ? (r.percents as string[])
      : DEFAULT_SETTINGS.percents;
  const handOut: HandOut = r.handOut === "mine" ? "mine" : "theirs";
  return { count, fee, mode, percents, handOut };
}

export function BossSplitCalculator() {
  const [items, setItems] = useState<Item[]>(() => [createItem()]);
  const [stored, setStored] = useStored<Settings>("bossSplit:settings", DEFAULT_SETTINGS);
  const settings = useMemo(() => cleanSettings(stored), [stored]);
  const dropFocus = useDropFocus();
  const { count, mode, percents, fee: feePercent, handOut } = settings;
  const update = (patch: Partial<Settings>) => setStored((prev) => ({ ...cleanSettings(prev), ...patch }));
  const [names, setNames] = useState<string[]>(DEFAULT_NAMES);
  // Party members on another server: their share crosses through the meso market (1 % more, shared by everyone).
  const [otherServer, setOtherServer] = useState<boolean[]>(() => Array(MAX_MEMBERS).fill(false));
  // What the last "금액 복사" did: the card whose button says so, and the words read out once (the buttons' own words
  // change only on the screen). Cleared after the button turns back, so the same card copied again is read out again.
  const [copyFlash, flashCopy] = useFlash<{ index: number; ok: boolean; note: string }>();
  const copiedIndex = copyFlash?.ok ? copyFlash.index : null;
  const copyNote = copyFlash?.note ?? "";
  const [imageBusy, setImageBusy] = useState(false);
  // How the last picture copy ended, shown on the button for a moment.
  const [imageResult, flashImageResult] = useFlash<ImageCopyResult>();
  const imageState: ImageState = imageBusy ? "working" : (imageResult ?? "idle");

  // An emptied name field falls back to the default, wherever the name is shown.
  const nameOf = (index: number) => names[index] || DEFAULT_NAMES[index];

  const totalGrossMeso = items.reduce((sum, item) => sum + item.grossMeso, 0);
  const feeRate = feePercent / 100;
  const netMeso = totalGrossMeso * (1 - feeRate);

  const sharePercents = useMemo(
    () =>
      mode === "equal"
        ? Array.from({ length: count }, () => 100 / count)
        : percents.slice(0, count).map((t) => parseNum(t, 0)),
    [mode, count, percents]
  );
  const percentSum = sharePercents.reduce((sum, p) => sum + p, 0);
  // Every share from 0 to 100 %: −10 and 110 also add up to 100 but would pay out more than was sold (Codex review,
  // 2026-11-14).
  const percentsInRange = sharePercents.every((p) => Number.isFinite(p) && p >= 0 && p <= 100);
  const isValidSplit = percentsInRange && Math.abs(percentSum - 100) < 0.01;

  const shares = useMemo(
    () =>
      computeBossSplit(
        isValidSplit ? netMeso : 0,
        sharePercents.map((p) => p / 100),
        feeRate,
        otherServer
      ),
    [isValidSplit, netMeso, sharePercents, feeRate, otherServer]
  );
  const anyOtherServer = otherServer.slice(1, count).some(Boolean);

  // Leader keeps finalMeso; everyone else is handed beforeMeso (their share plus the fee they pay again).
  // Other server: beforeMeso is what the leader sells on the meso market (handed out there) or hands over here with the
  // 1 % on top (handed out here); handedMeso what reaches the member.
  // Every card in whole meso, adding up to the net exactly (shown, copied and drawn as such).
  const whole = wholeMeso(isValidSplit ? netMeso : 0, shares.map((share, index) => (index === 0 ? share.finalMeso : share.beforeMeso)));
  const cards = shares.map((share, index) => {
    const cross = index > 0 && otherServer[index];
    const amount = whole[index];
    return {
      index,
      cross,
      name: nameOf(index),
      pctLabel: `${Math.round(sharePercents[index] * 10) / 10}%`,
      amount,
      // The amount the leader types in to hand it over, on top of the card and copied (user, 2026-12-06): an other-server
      // member handed out there gets what arrives after the market; everyone else the card's amount itself.
      main: cross && handOut === "theirs" ? Math.round(share.handedMeso) : amount,
      final: index === 0 ? amount : share.finalMeso,
      // One line for the image; the card shows an other-server member's amounts as rows instead.
      role:
        index === 0
          ? "실수령 기준 잔여 · 내가 갖는 몫"
          : cross
            ? handOut === "theirs"
              ? `그 서버에서 건넬 금액 · 메소마켓에 팔 금액 ${formatNumber(amount)} · 받는 몫 ${formatNumber(share.finalMeso)}`
              : `건넬 금액 (메소마켓 ${MARKET_PCT}% 포함) · 받는 몫 ${formatNumber(share.finalMeso)}`
            : `전달 금액 (수수료 포함) · 받는 몫 ${formatNumber(share.finalMeso)}`,
    };
  });
  const hasResult = isValidSplit && netMeso > 0;
  // The members' amounts as shown (whole meso): the net less this is exactly the leader's amount.
  const membersTotal = cards.slice(1).reduce((sum, card) => sum + card.amount, 0);

  function updateItem(id: string, grossMeso: number) {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, grossMeso } : item)));
  }

  function chooseMode(next: SplitMode) {
    // Start custom mode from the even split the user was just looking at.
    if (next === "custom" && mode !== "custom") {
      update({ mode: next, percents: [...evenPercents(count), ...percents.slice(count)] });
    } else update({ mode: next });
  }

  function chooseCount(next: number) {
    // The size already picked: keep the percentages typed for it rather than evening them out again.
    if (next === count) return;
    if (mode === "custom") {
      update({ count: next, percents: [...evenPercents(next), ...percents.slice(next)].slice(0, MAX_MEMBERS) });
    } else update({ count: next });
  }

  async function copyAmount(index: number, name: string, amount: number) {
    // Clipboard can be blocked (permissions, insecure origin): nothing to recover, a screen reader still hears it.
    const ok = await copyWhole(amount);
    flashCopy({ index, ok, note: ok ? `${name} 금액 복사됨` : `${name} 금액 복사 실패` });
  }

  async function copyImage() {
    if (!hasResult || imageBusy) return;
    setImageBusy(true);
    const data = {
      summary: `판매가 ${formatKoreanMeso(totalGrossMeso, { spaced: true }).replace(" 메소", "")} · 수수료 ${feePercent}% · ${count}명`,
      note: anyOtherServer ? `${NOTE} · ${CROSS_NOTE[handOut]}` : NOTE,
      cards: cards.map((c) => ({
        name: c.name,
        pctLabel: c.pctLabel,
        amount: formatNumber(c.main),
        kor: formatKoreanMeso(c.main, { spaced: true }),
        role: c.role,
        highlight: c.index > 0,
      })),
    };
    // The blob promise must go into ClipboardItem synchronously (Safari requirement): no await before this call.
    // The drawing code is fetched here, on the first picture, rather than with the page.
    const result = await copyImageBlob(import("@/lib/boss-split/split-image").then((m) => m.renderSplitImage(data)), "분배금-결과.png");
    setImageBusy(false);
    flashImageResult(result);
  }

  return (
    <div className="flex flex-col gap-2">
      <PageHeader title="분배금 계산기" description="판매가 · 수수료 · 인원만 고르면 바로 계산" />

      <section className="flex flex-col gap-[18px] tile p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">판매가</h2>
          <button
            type="button"
            data-add-row="split-items"
            onClick={() => setItems((prev) => [...prev, createItem()])}
            className="relative inline-flex h-[34px] items-center gap-1.5 rounded-lg border border-dashed border-border pr-3 pl-2.5 text-[13px] text-muted-foreground transition-[color,background-color,border-color,scale] after:absolute after:-inset-1 hover:border-primary hover:text-primary-text"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            아이템 추가
          </button>
        </div>

        <div className="flex flex-col gap-2.5">
          {items.map((item, index) => (
            <div key={item.id} className="flex items-start gap-2.5">
              <label className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-lg border border-control bg-background px-4 py-3.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-focus">
                <span className="text-xs text-muted-foreground">아이템 {index + 1}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={item.grossMeso === 0 ? "" : formatNumber(item.grossMeso)}
                  placeholder="0"
                  onChange={(e) => handleMesoInput(e, (value) => updateItem(item.id, value))}
                  aria-label={`아이템 ${index + 1} 판매가 (메소)`}
                  className="w-full bg-transparent text-right font-num text-[26px] font-bold text-foreground outline-none placeholder:text-muted-foreground/60 sm:text-[30px]"
                />
                <span className="text-right text-xs text-muted-foreground">
                  {formatKoreanMeso(item.grossMeso, { spaced: true })}
                </span>
              </label>
              {(items.length > 1) && (
                <div className="mt-2 shrink-0">
                <button
                  type="button"
                  data-drop-row="split-items"
                  onClick={(e) => {
                    // One item left has no 빼기: "아이템 추가" takes the focus.
                    dropFocus(e.currentTarget, () => document.querySelector<HTMLElement>('[data-add-row="split-items"]'));
                    setItems((prev) => prev.filter((x) => x.id !== item.id));
                  }}
                  aria-label={`아이템 ${index + 1} 빼기`}
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
              )}
            </div>
          ))}
        </div>

        {/* Full-width button rows: each option shares the width, so 2~6 fits one line on a phone. */}
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,2fr)_minmax(0,5fr)]">
          <ChoiceRow label="경매장 수수료" columns="grid-cols-2">
            {AUCTION_FEE_OPTIONS.map((fee) => (
              <ChoiceButton key={fee} on={feePercent === fee} onClick={() => update({ fee })}>
                {fee}%
              </ChoiceButton>
            ))}
          </ChoiceRow>
          <ChoiceRow label="인원 (명)" columns="grid-cols-5">
            {COUNT_OPTIONS.map((n) => (
              <ChoiceButton key={n} on={count === n} onClick={() => chooseCount(n)} ariaLabel={`${n}명`}>
                {n}
              </ChoiceButton>
            ))}
          </ChoiceRow>
        </div>

        <div className="flex flex-col gap-2.5 border-t border-dashed border-border pt-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-muted-foreground">분배 비율</span>
            <div className="inline-flex gap-0.5 rounded-xl bg-muted p-1" role="radiogroup" aria-label="분배 비율" onKeyDown={pickWithArrows}>
              <SegmentButton on={mode === "equal"} onClick={() => chooseMode("equal")}>
                균등
              </SegmentButton>
              <SegmentButton on={mode === "custom"} onClick={() => chooseMode("custom")}>
                자율
              </SegmentButton>
            </div>
          </div>
          <Reveal open={mode === "custom"} className="flex flex-col gap-2.5">
              <div className={cn("grid gap-2", PERCENT_COLS[count])}>
                {Array.from({ length: count }, (_, i) => (
                  // Corner 16 = the field inside (6) + the 10px between them.
                  <label
                    key={i}
                    className="flex min-w-0 flex-col items-center gap-1.5 rounded-[1rem] tile-edge bg-background px-2.5 py-3"
                  >
                    <span className="w-full truncate text-center text-[13px] font-semibold" data-tip={nameOf(i)}>
                      {nameOf(i)}
                    </span>
                    <span className="relative w-full">
                    {/* Text in, a number when the shares are worked out: an emptied field stays empty (counted as 0). */}
                    <NumberField
                      value={percents[i]}
                      decimal
                      most={6}
                      onChange={(t) =>
                        setStored((prev) => {
                          const s = cleanSettings(prev);
                          return { ...s, percents: s.percents.map((p, j) => (j === i ? t : p)) };
                        })
                      }
                      label={`${nameOf(i)} 비율 (%)`}
                      className="flex w-full"
                      inputClassName="h-11 w-full rounded-sm bg-card pr-7 pl-2 text-center text-lg max-sm:text-lg"
                    />
                    <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted-foreground">
                      %
                    </span>
                    </span>
                  </label>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className={cn("font-semibold", isValidSplit ? "text-foreground" : "text-destructive")}>
                  합계 {Math.round(percentSum * 10) / 10}%
                </span>
                <span className={isValidSplit ? "text-muted-foreground" : "text-destructive"}>
                  {isValidSplit ? "100% 맞음" : percentsInRange ? "합계 100% 필요" : "0 ~ 100% 로"}
                </span>
              </div>
          </Reveal>
        </div>
      </section>

      <section aria-label="계산 결과" className="flex flex-col gap-4 tile px-5 py-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold">계산 결과</h2>
          <span className="text-[13px] text-muted-foreground">
            수수료 {feePercent}% · {count}명 · 실수령 {formatNumber(netMeso)}
          </span>
        </div>

        {/* Each card is seven rows of one subgrid (user, 2026-11-14: the leader's lines sat higher than the members'):
            cards side by side share every row's height, so names, amounts, rows and buttons line up whatever wraps. */}
        <div className={cn("grid grid-cols-1 gap-3", GRID_COLS[count])}>
          {cards.map((card) => {
            const highlight = card.index > 0;
            const copied = copiedIndex === card.index;
            return (
              <div
                key={card.index}
                className={cn(
                  "row-span-7 grid grid-rows-subgrid justify-items-center gap-y-1.5 rounded-lg border px-4 pt-5 pb-4 text-center",
                  count === 5 && "sm:col-span-2",
                  count === 5 && FIVE_CARD[card.index],
                  highlight ? "border-primary bg-primary-soft" : "tile-edge bg-background"
                )}
              >
                <span className="inline-flex max-w-full items-center gap-1.5">
                  <input
                    type="text"
                    value={names[card.index]}
                    onChange={(e) =>
                      setNames((prev) => prev.map((n, j) => (j === card.index ? e.target.value : n)))
                    }
                    placeholder={DEFAULT_NAMES[card.index]}
                    aria-label={`${DEFAULT_NAMES[card.index]} 이름`}
                    size={Math.max(4, nameOf(card.index).length + 1)}
                    // 16px on a phone: iOS zooms the page in on a field with smaller text.
                    className="min-w-0 rounded-md border border-transparent bg-transparent px-1 text-center text-base font-bold outline-none field-sizing-content hover:border-border focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-focus sm:text-sm"
                  />
                  <span className="shrink-0 rounded-full bg-muted px-2 py-px text-xs font-bold">{card.pctLabel}</span>
                </span>
                {highlight ? (
                  <>
                    {/* Same or other server as a choice of two (user, 2026-11-14: the "타 서버" pill read as a
                        label, not as something to press). */}
                    <TwoWay
                      label={`${card.name} 서버`}
                      value={card.cross ? "other" : "same"}
                      options={SERVERS}
                      onChange={(v) => setOtherServer((prev) => prev.map((x, j) => (j === card.index ? v === "other" : x)))}
                    />
                    <span className="text-xs text-pretty text-muted-foreground">
                      {!card.cross ? "같은 서버에서 바로 건넴" : handOut === "theirs" ? "메소마켓에 팔아 그 서버에서 건넴" : "내 서버에서 건넴 · 그 사람이 바꿔 감"}
                    </span>
                  </>
                ) : (
                  <>
                    {/* The leader's two rows of the same height: where the members have their switch, a label, or with a
                        member on another server where the leader hands out (user, 2026-12-06: whoever moves loses nothing). */}
                    {anyOtherServer ? (
                      <TwoWay label="분배하는 곳" value={handOut} options={HAND_OUT} onChange={(v) => update({ handOut: v })} />
                    ) : (
                      <span className="self-center rounded-full tile-edge px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-muted-foreground">내가 갖는 몫</span>
                    )}
                    <span className="text-xs text-pretty text-muted-foreground">실수령에서 파티원 몫을 뺀 나머지</span>
                  </>
                )}
                <span
                  className={cn(
                    "max-w-full self-center font-num text-[26px] leading-tight font-bold break-all sm:text-[30px]",
                    highlight ? "text-primary-text" : "text-foreground"
                  )}
                >
                  {formatNumber(card.main)}
                </span>
                <span className="text-[13px] text-muted-foreground">
                  {card.cross && (handOut === "theirs" ? "그 서버에서 건넬 금액 · " : `메소마켓 ${MARKET_PCT}% 포함 · `)}
                  {formatKoreanMeso(card.main, { spaced: true })}
                </span>
                {/* Two rows on every card. Members: what reaches them and the share after the usual fee; the leader:
                    the net it starts from and the members' amounts taken out of it. */}
                <div className={cn("flex w-full max-w-72 flex-col gap-1 border-t pt-2 text-[13px]", highlight ? "border-primary/30" : "border-border")}>
                  <span className="flex justify-between gap-3">
                    <span className="text-muted-foreground">{!highlight ? `실수령 (수수료 ${feePercent}% 뒤)` : card.cross && handOut === "theirs" ? "메소마켓에 팔 금액" : "건넬 금액 (수수료 포함)"}</span>
                    {/* The two amounts stand one over the other: digits of one width keep them in columns. */}
                    <b className="font-num">
                      <Digits>{formatNumber(!highlight ? (isValidSplit ? netMeso : 0) : card.amount)}</Digits>
                    </b>
                  </span>
                  <span className="flex justify-between gap-3">
                    <span className="text-muted-foreground">{highlight ? (card.cross && handOut === "mine" ? `받는 몫 (${feePercent}% · ${MARKET_PCT}% 뒤)` : `받는 몫 (수수료 ${feePercent}% 뒤)`) : "파티원 몫 합계"}</span>
                    <b className="font-num">
                      <Digits>{formatNumber(highlight ? card.final : membersTotal)}</Digits>
                    </b>
                  </span>
                </div>
                {/* The last row of the subgrid: the buttons of a row of cards line up. */}
                <div className="self-end pt-1.5">
                  <button
                    type="button"
                    onClick={() => copyAmount(card.index, card.name, card.main)}
                    disabled={!hasResult}
                    // Six buttons with the same words: the card's name tells them apart.
                    aria-label={`${card.name} 금액 복사`}
                    // The icon's side has less padding: its glyph has air inside its box.
                    className="inline-flex h-[38px] items-center gap-1.5 rounded-lg tile-edge bg-background pr-3.5 pl-3 text-[13px] font-semibold transition-[color,background-color,scale] disabled:opacity-50"
                  >
                    <SwapLabel
                      on={copied}
                      from={
                        <>
                          <Copy className="size-3.5" aria-hidden="true" />
                          금액 복사
                        </>
                      }
                      to={
                        <>
                          <Check className="size-3.5" aria-hidden="true" />
                          복사됨
                        </>
                      }
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <span className="sr-only" aria-live="polite">
          {copyNote}
        </span>

        {!hasResult && (
          <p className="text-center text-sm text-muted-foreground">
            {isValidSplit ? "판매가를 넣으면 금액 표시" : percentsInRange ? "비율 합계 100%로 맞추면 금액 표시" : "비율은 0 ~ 100%로 넣으면 금액 표시"}
          </p>
        )}

        <p className="flex items-start justify-center gap-1.5 text-center text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {NOTE}
          {anyOtherServer ? ` · ${CROSS_NOTE[handOut]}` : ""} · “금액 복사” = 숫자만
        </p>

        <div className="flex flex-col items-center gap-1.5 border-t border-border pt-3.5">
          <SoftButton
            type="button"
            onClick={copyImage}
            disabled={!hasResult || imageState === "working"}
            aria-live="polite"
            className="inline-flex h-[46px] items-center rounded-lg bg-primary pr-7 pl-6 text-[15px] font-bold text-primary-foreground transition-[color,background-color,scale] disabled:opacity-50"
          >
            {/* Every wording lies in one grid cell, so the button is as wide as the longest from the start and its two
                ends stay put while the words change; the one on show fades in over the one before. Read out once, from
                the plain copy. */}
            <span className="sr-only">{IMAGE_LABEL[imageState]}</span>
            <span aria-hidden="true" className="inline-grid">
              {IMAGE_STATES.map((state) => (
                <span
                  key={state}
                  className={cn(
                    "col-start-1 row-start-1 inline-flex items-center justify-center gap-2 whitespace-nowrap transition-[opacity,filter] duration-300 ease-[cubic-bezier(0.2,0,0,1)]",
                    state === imageState ? "opacity-100 blur-none" : cn("opacity-0 blur-xs", UNSEEN_STILL)
                  )}
                >
                  {state === "working" ? <Spinner /> : <ImageIcon className="size-4" />}
                  {IMAGE_LABEL[state]}
                </span>
              ))}
            </span>
          </SoftButton>
          <span className="text-xs text-pretty text-muted-foreground">결과를 그림으로 복사 → 디스코드 · 카톡에 붙여 넣기</span>
        </div>
      </section>
    </div>
  );
}

function ChoiceRow({
  label,
  columns,
  children,
}: {
  label: string;
  columns: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold text-muted-foreground" aria-hidden="true">
        {label}
      </span>
      {/* Track radius 14 = button radius 10 + the 4px between them (3px of padding and the 1px edge, which is what
          still draws the track where shadows are not drawn). One Tab stop, the arrows pick (roving.ts). */}
      <div role="radiogroup" aria-label={label} onKeyDown={pickWithArrows} className={cn("grid gap-1 rounded-xl tile-edge bg-background p-[3px]", columns)}>
        {children}
      </div>
    </div>
  );
}

function ChoiceButton({
  on,
  onClick,
  ariaLabel,
  children,
}: {
  on: boolean;
  onClick: () => void;
  ariaLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      // Every row has one picked option: it is the row's stop for Tab.
      tabIndex={on ? 0 : -1}
      onClick={onClick}
      aria-label={ariaLabel}
      className={cn(
        "h-[42px] rounded-lg text-[15px] transition-[background-color,color,scale] active:scale-[0.96]",
        on ? "bg-primary font-bold text-primary-foreground" : "font-medium text-muted-foreground hover:text-foreground"
      )}
    >
      {children}
    </button>
  );
}

function SegmentButton({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      tabIndex={on ? 0 : -1}
      onClick={onClick}
      // The transparent border is the picked button's edge where shadows are not drawn; the `after` box makes the
      // 34px button as tall as its 42px track to the finger.
      className={cn(
        "relative h-[34px] rounded-lg border border-transparent px-[13px] text-[13px] transition-[background-color,color,box-shadow,scale] after:absolute after:inset-x-0 after:-inset-y-1 active:scale-[0.96]",
        on ? "bg-card font-bold text-primary-text shadow-tile" : "text-muted-foreground hover:text-foreground"
      )}
    >
      <SteadyText>{children}</SteadyText>
    </button>
  );
}

