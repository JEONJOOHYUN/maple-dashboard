// The one way the pages bring a member's boss records up to now (the home tile, 내 수익, boss revenue): one sync per
// member at a time on this server instance, and one allowance for all three that only a sync that runs spends
// (lib/income/sync-gate.ts).
import "server-only";
import { allowAttempt } from "@/lib/rate-limit";
import { syncBoss } from "./boss";
import { syncGate } from "./sync-gate";

/** Syncs a member may run in 10 minutes, whichever page asked. */
const SYNCS = 20;
/** A sync this recent answers again for the home tile and 내 수익 (20 in 10 minutes = one every 30 seconds). */
const RECENT_MS = 30_000;

export const syncMemberBoss = syncGate({
  run: (memberId) => syncBoss(memberId),
  allow: (memberId) => allowAttempt([{ name: "income:sync", value: memberId, max: SYNCS, windowSeconds: 600 }]),
  recentMs: RECENT_MS,
});
