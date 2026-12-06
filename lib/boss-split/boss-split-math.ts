// 보스 분배금 계산 로직.
//
// 파티장(항상 첫 번째 구성원)이 아이템을 판매해 실수령액을 받고, 다른
// 파티원에게는 그 몫을 다시 거래(경매장 재등록 등)로 보내야 하므로
// 그 몫에는 수수료가 한 번 더 붙는다고 가정합니다. 그래서 목표 분배
// 비율(ratio)대로 "최종 분배금"이 나오게 하려면, 실제로 실수령액에서
// 떼어내는 금액(before)은 파티원마다 다르게 역산해야 합니다.
//
// 타 서버 파티원: 파티장이 메소마켓에서 메소를 메이플포인트로 바꿔(수수료 1%, 파는 쪽 = 파티장이 냄) 그 서버로
// 가져가 다시 메소로 바꾼 뒤 건네야 합니다. 그래서 그 사람 몫에는 메소마켓 수수료가 한 번 더 붙습니다.
// 수수료는 다른 수수료와 마찬가지로 모두가 비율대로 나눠 부담합니다(최종 분배금이 비율대로 나오게).
// 예외: 파티장이 그 사람 몫의 메소마켓 수수료를 혼자 내기로 하면(leaderPays) 그 사람은 같은 서버와 같은 몫을 받고,
// 수수료만큼 파티장 몫이 줄어듭니다(2026-12-06 사용자).
export const MESO_MARKET_FEE_RATE = 0.01;
/** Auction house fee choices in percent; the first is the default. Boss revenue offers the same ones. */
export const AUCTION_FEE_OPTIONS = [3, 5] as const;
export type AuctionFee = (typeof AUCTION_FEE_OPTIONS)[number];

type SplitShare = {
  ratio: number; // 0~1, 전체 합이 1이어야 함
  beforeMeso: number; // 이 사람 몫으로 실수령액에서 떼어낸 금액 (수수료 적용 전, 타 서버면 메소마켓에 팔 금액)
  handedMeso: number; // 그 사람에게 실제로 건네는 금액 (받는 사람이 다시 낼 수수료 포함). 같은 서버면 beforeMeso 와 같음
  finalMeso: number; // 실제로 받는 최종 분배금
  deduction: number; // beforeMeso - finalMeso
};

export function computeBossSplit(
  netMeso: number,
  ratios: number[],
  transferFeeRate: number,
  /** 구성원별 타 서버 여부 (파티장 = 첫 번째는 무시). 없으면 모두 같은 서버. */
  otherServer: boolean[] = [],
  /** 구성원별로 그 사람의 메소마켓 수수료를 파티장이 혼자 내는지 (타 서버일 때만 뜻이 있음). */
  leaderPays: boolean[] = []
): SplitShare[] {
  if (ratios.length === 0 || netMeso <= 0) {
    return ratios.map((ratio) => ({ ratio, beforeMeso: 0, handedMeso: 0, finalMeso: 0, deduction: 0 }));
  }

  // 그 사람 몫에서 수수료를 내고 남는 비율: 받는 사람이 다시 내는 수수료 × (타 서버면, 모두가 나눠 낼 때) 메소마켓 수수료.
  const handKeep = 1 - transferFeeRate;
  const market = (index: number) => index > 0 && otherServer[index] === true;
  const keep = ratios.map((_, index) => (index === 0 ? 1 : handKeep * (market(index) && !leaderPays[index] ? 1 - MESO_MARKET_FEE_RATE : 1)));
  const denominator = ratios.reduce((sum, ratio, index) => sum + ratio / keep[index], 0);
  const scale = denominator > 0 ? netMeso / denominator : 0;

  const shares = ratios.map((ratio, index) => {
    const finalMeso = ratio * scale;
    const handedMeso = index === 0 ? finalMeso : finalMeso / handKeep;
    const beforeMeso = market(index) ? handedMeso / (1 - MESO_MARKET_FEE_RATE) : index === 0 ? finalMeso : handedMeso;
    return { ratio, beforeMeso, handedMeso, finalMeso, deduction: beforeMeso - finalMeso };
  });
  // 파티장이 낸 메소마켓 수수료는 파티장 몫에서 나갑니다.
  const paid = shares.reduce((sum, s, index) => sum + (market(index) && leaderPays[index] ? s.beforeMeso - s.handedMeso : 0), 0);
  if (paid > 0) {
    const leader = shares[0];
    leader.finalMeso = leader.beforeMeso = leader.handedMeso = leader.finalMeso - paid;
  }
  return shares;
}

/**
 * What one member gets from drops sold for `grossMeso`, split evenly among `count` on the same server: exactly the
 * "받는 몫" a member card of the calculator shows (its even percentages, its rounding). Alone, the sale after the fee.
 * Boss revenue uses this so both pages give the same number.
 */
export function evenMemberShare(grossMeso: number, count: number, feePercent: number): number {
  const n = Math.max(1, Math.round(count));
  const feeRate = feePercent / 100;
  const netMeso = grossMeso * (1 - feeRate);
  if (n === 1) return Math.max(0, Math.round(netMeso));
  const shares = computeBossSplit(netMeso, Array.from({ length: n }, () => 100 / n / 100), feeRate);
  return Math.round(shares[n - 1].finalMeso);
}

/**
 * What one member gets when the drops are not split evenly: `percent` of them for this member, the rest evenly among
 * the others, the calculator's way (fee on the sale, again on each part handed over). Whoever takes the largest part
 * sells and hands the others theirs; on a tie someone else sells, so an even percent gives `evenMemberShare`.
 * 100 = one member takes everything and sells it (no handing over); 0 = nothing.
 */
export function memberShare(grossMeso: number, count: number, feePercent: number, percent: number): number {
  const n = Math.max(1, Math.round(count));
  const feeRate = feePercent / 100;
  const netMeso = grossMeso * (1 - feeRate);
  if (n === 1 || percent >= 100) return Math.max(0, Math.round(netMeso));
  if (!(percent > 0)) return 0;
  const mine = percent / 100;
  const other = (1 - mine) / (n - 1);
  // A hair over the others' part, not float noise of an even split (33.33… vs 33.33…).
  const sells = mine > other + 1e-9;
  const ratios = Array.from({ length: n }, () => other);
  ratios[sells ? 0 : n - 1] = mine;
  const shares = computeBossSplit(netMeso, ratios, feeRate);
  return Math.round(shares[sells ? 0 : n - 1].finalMeso);
}

/**
 * Whole meso for every card, the leader first: the net in whole meso, shared out by the largest remainder over the
 * exact amounts (the leader's final share, each member's amount taken out of the net). The cards add up to the
 * net exactly, none goes below zero, and each is within a meso of its exact amount. Rounding every member on its
 * own could take a meso more than the net and leave a leader on 0 % at −1 (Codex review, 2026-11-14).
 * A negative (or not a number) amount is no split at all: every card is 0 rather than a clamped share that would pay
 * out more than the net.
 */
export function wholeMeso(netMeso: number, exact: number[]): number[] {
  if (netMeso <= 0 || exact.some((v) => !(v >= 0))) return exact.map(() => 0);
  const out = exact.map((v) => Math.floor(v));
  let left = Math.round(netMeso) - out.reduce((sum, v) => sum + v, 0);
  // Largest fractional part first; on a tie the earlier card (the leader first).
  const order = exact.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  return out;
}
