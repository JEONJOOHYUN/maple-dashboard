import assert from "node:assert/strict";
import { test } from "node:test";
import { MESO_MARKET_FEE_RATE, computeBossSplit, evenMemberShare, memberShare, wholeMeso } from "./boss-split-math.ts";

const near = (a: number, b: number, label: string) => assert.ok(Math.abs(a - b) < 1e-6, `${label}: ${a} vs ${b}`);

test("same server: everyone ends with the same share after the second fee", () => {
  // Sold for 10억 at 5 %: 9.5억 in hand, two people.
  const [leader, member] = computeBossSplit(950_000_000, [0.5, 0.5], 0.05);
  near(leader.finalMeso, member.finalMeso, "equal final shares");
  near(member.beforeMeso * 0.95, member.finalMeso, "member pays the fee again");
  near(member.handedMeso, member.beforeMeso, "handed amount is the amount set aside");
  near(leader.finalMeso + member.beforeMeso, 950_000_000, "nothing left over");
});

test("other server: the meso market takes 1 % more out of that member's amount, shared by everyone", () => {
  const net = 950_000_000;
  const [leader, near1, far] = computeBossSplit(net, [1 / 3, 1 / 3, 1 / 3], 0.05, [false, false, true]);
  near(leader.finalMeso, near1.finalMeso, "same final share (same server)");
  near(leader.finalMeso, far.finalMeso, "same final share (other server)");
  // Sold on the meso market → 1 % gone → handed over on the other server → the member pays the usual fee.
  near(far.beforeMeso * (1 - MESO_MARKET_FEE_RATE), far.handedMeso, "what is left after the meso market");
  near(far.handedMeso * 0.95, far.finalMeso, "then the usual fee");
  // Handed over here instead and sold by the member: the same two fees, in the other order — the same amount.
  near(far.beforeMeso * 0.95 * (1 - MESO_MARKET_FEE_RATE), far.finalMeso, "handed out here");
  near(leader.finalMeso + near1.beforeMeso + far.beforeMeso, net, "nothing left over");
  // Everyone gets a little less than when nobody is on another server.
  const plain = computeBossSplit(net, [1 / 3, 1 / 3, 1 / 3], 0.05);
  assert.ok(leader.finalMeso < plain[0].finalMeso);
});

test("nobody loses more than another: every final share follows the ratios, whoever is on another server", () => {
  for (let n = 2; n <= 6; n++)
    for (const fee of [0.03, 0.05])
      for (let mask = 0; mask < 1 << (n - 1); mask++) {
        const other = [false, ...Array.from({ length: n - 1 }, (_, i) => !!(mask & (1 << i)))];
        for (const ratios of [Array(n).fill(1 / n), Array.from({ length: n }, (_, i) => (i + 1) / ((n * (n + 1)) / 2))]) {
          const shares = computeBossSplit(1_234_567_890, ratios, fee, other);
          const per = shares[0].finalMeso / ratios[0];
          shares.forEach((s, i) => near(s.finalMeso / ratios[i], per, `n ${n} fee ${fee} mask ${mask} member ${i}`));
          near(shares.reduce((sum, s, i) => sum + (i === 0 ? s.finalMeso : s.beforeMeso), 0), 1_234_567_890, "nothing left over");
        }
      }
  // The user's five (2,910,000,000 · 3% · members 1 and 3 on another server): one share for all five.
  const five = computeBossSplit(2_910_000_000, Array(5).fill(0.2), 0.03, [false, true, false, true, false]);
  assert.deepEqual(five.map((s) => Math.round(s.finalMeso)), Array(5).fill(Math.round(five[0].finalMeso)));
});

test("the leader's own flag is ignored, custom ratios keep their proportions, empty input is zero", () => {
  const a = computeBossSplit(1_000_000_000, [0.5, 0.3, 0.2], 0.03, [true, true, false]);
  near(a[1].finalMeso / a[0].finalMeso, 0.3 / 0.5, "ratio kept for the other-server member");
  near(a[2].finalMeso / a[0].finalMeso, 0.2 / 0.5, "ratio kept for the same-server member");
  near(a[0].beforeMeso, a[0].finalMeso, "leader keeps the share as is");
  assert.deepEqual(computeBossSplit(0, [0.5, 0.5], 0.05, [false, true]).map((s) => s.beforeMeso), [0, 0]);
});

/** The exact amount each card stands for: the leader's final share, each member's amount out of the net. */
const exactOf = (shares: ReturnType<typeof computeBossSplit>) => shares.map((s, i) => (i === 0 ? s.finalMeso : s.beforeMeso));

test("whole meso: the cards add up to the net, each within a meso of its exact amount", () => {
  for (const [ratios, other] of [
    [[0.2, 0.2, 0.2, 0.2, 0.2], [false, false, true, false, false]],
    [[0.5, 0.5], [false, true]],
    [[1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6], [false, true, true, false, true, false]],
  ] as const) {
    const net = 1234567890 * 0.97;
    const exact = exactOf(computeBossSplit(net, [...ratios], 0.03, [...other]));
    const whole = wholeMeso(net, exact);
    assert.equal(whole.reduce((sum, v) => sum + v, 0), Math.round(net));
    whole.forEach((v, i) => assert.ok(Math.abs(v - exact[i]) < 1, `card ${i}: ${v} vs ${exact[i]}`));
  }
});

test("whole meso: a leader on 0 % never goes below zero", () => {
  // The case that rounded every member up: net 970,000,002 but members 970,000,003.
  const net = 1000000002 * 0.97;
  const whole = wholeMeso(net, exactOf(computeBossSplit(net, [0, 0.33, 0.33, 0.34], 0.03)));
  assert.ok(whole.every((v) => v >= 0));
  assert.equal(whole.reduce((sum, v) => sum + v, 0), Math.round(net));
  assert.equal(wholeMeso(0, [1, 2]).join(), "0,0");
});

test("whole meso: a negative share is no split, never a payout above the net", () => {
  // −10 % and 110 % add up to 100 %; the calculator does not show it, and the split pays nothing either.
  const net = 1000000000 * 0.97;
  const whole = wholeMeso(net, exactOf(computeBossSplit(net, [-0.1, 1.1], 0.03)));
  assert.deepEqual(whole, [0, 0]);
});

test("an even member share is what a member card of the calculator shows", () => {
  // Alone: the sale after the fee.
  assert.equal(evenMemberShare(3_300_000_000, 1, 3), 3_201_000_000);
  assert.equal(evenMemberShare(3_300_000_000, 1, 5), 3_135_000_000);
  // 3 members, 3 %: 33억 x 0.97 / (1 + 2 / 0.97) = 10억 4,540만 (rounded like the card).
  assert.equal(evenMemberShare(3_300_000_000, 3, 3), Math.round((3_300_000_000 * 0.97) / (1 + 2 / 0.97)));
  for (const fee of [3, 5]) {
    for (const n of [2, 3, 4, 5, 6]) {
      // The calculator: net = gross x (1 - fee), even percentages, a member card shows round(finalMeso).
      const shares = computeBossSplit(1_234_567_891 * (1 - fee / 100), Array.from({ length: n }, () => 100 / n / 100), fee / 100);
      for (let i = 1; i < n; i++) assert.equal(evenMemberShare(1_234_567_891, n, fee), Math.round(shares[i].finalMeso));
    }
  }
  assert.equal(evenMemberShare(0, 3, 3), 0);
  assert.equal(evenMemberShare(0, 1, 3), 0);
});

test("a member share at a set percent: all, none, even, and more or less than even", () => {
  const gross = 3_300_000_000;
  const net = gross * 0.97;
  // One takes everything and sells it: the sale after the fee, nothing handed over.
  assert.equal(memberShare(gross, 3, 3, 100), Math.round(net));
  assert.equal(memberShare(gross, 3, 3, 0), 0);
  // Alone the percent does not matter.
  assert.equal(memberShare(gross, 1, 3, 40), Math.round(net));
  // An even percent is the even share, to the meso.
  for (const n of [2, 3, 4, 5, 6]) assert.equal(memberShare(gross, n, 3, 100 / n), evenMemberShare(gross, n, 3), `${n}`);
  // 70 % of two: this member sells and hands 30 % over (the fee again on that part only).
  const [mine70] = computeBossSplit(net, [0.7, 0.3], 0.03);
  assert.equal(memberShare(gross, 2, 3, 70), Math.round(mine70.finalMeso));
  // 30 % of two: the other sells, this member receives.
  const [, mine30] = computeBossSplit(net, [0.7, 0.3], 0.03);
  assert.equal(memberShare(gross, 2, 3, 30), Math.round(mine30.finalMeso));
  // More percent never gives less.
  let last = 0;
  for (let p = 0; p <= 100; p++) {
    const v = memberShare(gross, 4, 5, p);
    assert.ok(v >= last, `${p}`);
    last = v;
  }
});

