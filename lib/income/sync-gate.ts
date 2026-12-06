// One boss-record sync per member at a time, shared by every page that brings the records up to now (the home tile,
// 내 수익, boss revenue: lib/income/sync.ts). Pure (the run and the allowance are passed in), so it can be tested.
//  · A call while a sync runs waits for that one instead of starting its own.
//  · A sync that ended a moment ago answers again for a call that does not bring anything new (`fresh` false).
//  · The allowance is spent only by a sync that actually runs (and asks NEXON): waiting for one or reusing one is free.

/** What a sync did (lib/income/boss.ts syncBoss). */
export type BossSync = "same" | "changed" | "same-late" | "changed-late" | "none" | "failed";
/** limited = the member's allowance was spent: nothing ran. */
export type GatedSync = BossSync | "limited";

/**
 * Two runs one after the other answer as one: rows written by the first must still be read by the caller, whatever
 * the second found.
 */
export function joined(prev: GatedSync | null, next: GatedSync): GatedSync {
  if (!prev?.startsWith("changed") || next.startsWith("changed")) return next;
  return next === "same" ? "changed" : "changed-late";
}

type Gate = {
  run: (memberId: string) => Promise<BossSync>;
  /** Counts one run against the member's allowance; false = spent. */
  allow: (memberId: string) => Promise<boolean>;
  /** How long a finished sync answers again for a call that brings nothing new. */
  recentMs: number;
  clock?: () => number;
};

/**
 * `fresh` = the caller has just kept answers a running sync may have read before (the boss revenue page's
 * schedulers): it asks for one more run after the one going, so N such calls at once make at most two runs, and it
 * never takes a finished sync's answer.
 */
export function syncGate({ run, allow, recentMs, clock = Date.now }: Gate): (memberId: string, fresh?: boolean) => Promise<GatedSync> {
  const going = new Map<string, { again: boolean; done: Promise<GatedSync> }>();
  const ended = new Map<string, { at: number; result: GatedSync }>();
  return (memberId, fresh = false) => {
    const running = going.get(memberId);
    if (running) {
      if (fresh) running.again = true;
      return running.done;
    }
    const last = ended.get(memberId);
    if (last && clock() - last.at >= recentMs) ended.delete(memberId);
    else if (last && !fresh) return Promise.resolve(last.result);
    const entry = { again: false, done: Promise.resolve<GatedSync>("same") };
    entry.done = (async () => {
      let result: GatedSync | null = null;
      do {
        entry.again = false;
        // A run asked for after one already ran, past the allowance, leaves the first one's answer.
        if (!(await allow(memberId).catch(() => false))) return result ?? "limited";
        result = joined(result, await run(memberId).catch((): BossSync => "failed"));
      } while (entry.again);
      return result;
    })().then((result) => {
      going.delete(memberId);
      // Only an answer that came through is given again; a failure is asked again next time.
      if (result !== "failed" && result !== "limited") ended.set(memberId, { at: clock(), result });
      return result;
    });
    going.set(memberId, entry);
    return entry.done;
  };
}
