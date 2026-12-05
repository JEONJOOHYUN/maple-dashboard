import { problemLine } from "@/components/revenue/styles";

/** Characters whose scheduler did not come, under the boss and homework boards (read out when it shows up). */
/**
 * NEXON had not filled the day's daily homework yet when the board was asked (lib/homework/thin.ts dailyBehind): what
 * was done since midnight is not in it yet. Told from the answers, not the clock; not a failure, so a status line.
 */
export function BehindLine({ behind }: { behind: boolean }) {
  return behind ? (
    <p role="status" className="px-1 text-[13px] text-muted-foreground">
      넥슨 자료가 아직 갱신 전 → 오늘 한 일일 숙제는 조금 뒤 새로 고침
    </p>
  ) : null;
}

export function MissedLine({ failed }: { failed: number }) {
  return failed > 0 ? (
    <p role="alert" className={problemLine}>
      {failed}명의 스케줄러를 못 받음 → 새로 고침
    </p>
  ) : null;
}
