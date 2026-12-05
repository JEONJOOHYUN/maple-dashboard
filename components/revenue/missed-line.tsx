import { problemLine } from "@/components/revenue/styles";

/** Characters whose scheduler did not come, under the boss and homework boards (read out when it shows up). */
export function MissedLine({ failed }: { failed: number }) {
  return failed > 0 ? (
    <p role="alert" className={problemLine}>
      {failed}명의 스케줄러를 못 받음 → 새로 고침
    </p>
  ) : null;
}
