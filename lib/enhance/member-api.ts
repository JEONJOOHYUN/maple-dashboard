// 강화 기록 with a key a member kept with the account (user 2026-12-05): the key never reaches the browser, so the
// browser hands the requests to the server (app/enhance/actions.ts askNexon), which asks NEXON with the opened key.
// The boards are unchanged: they get an `Api` like the one for a browser key (client.ts createApi), only this one
// gathers the requests made at once into one Server Action call. The browser sends one Server Action at a time, so
// the next batch goes when the last one is back, holding whatever was asked meanwhile.
import { CODE_KINDS } from "../nexon/open-api.ts";
import { ApiError, type Api, type ApiErrorKind } from "./client.ts";

/** One request, as the server takes it (lib/enhance/member.ts checks both against what 강화 기록 asks). */
export type Ask = { path: string; params: Record<string, string> };
/** NEXON's answer, or why there is none (`code` = NEXON's own error code when it gave one). */
export type Answer = { body: unknown } | { problem: string; code?: string };
/** guest = no session any more (shown as a network failure: signing in again fixes it) · limited = too many calls in a short while · failed = the account could not be opened. */
export type Sent = Answer[] | "guest" | "limited" | "failed";
export type Send = (account: string, asks: Ask[]) => Promise<Sent>;

/** Requests in one call: the server checks the same number. */
export const MOST_ASKS = 40;
/** The key-like name of a member's account in 강화 기록's key slots ("member:m12"): never a NEXON key's shape. */
export const MEMBER_PREFIX = "member:";
export const isMemberKey = (key: string) => key.startsWith(MEMBER_PREFIX);

/** What 강화 기록 asks NEXON (client.ts · sync.ts), checked by the server (lib/enhance/member.ts) and the parameters each takes. */
const ALLOWED: Record<string, readonly string[]> = {
  "character/list": [],
  id: ["character_name"],
  "character/item-equipment": ["ocid"],
  "character/propensity": ["ocid"],
  "history/starforce": ["count", "date", "cursor"],
  "history/potential": ["count", "date", "cursor"],
  "history/cube": ["count", "date", "cursor"],
  "history/soul-potential": ["count", "date", "cursor"],
};
// A value goes in the query (URLSearchParams encodes it): letters, digits and what a date or NEXON's cursor holds.
const VALUE = /^[\p{L}\p{N}_\-:.+/=]{1,500}$/u;

/** The requests as asked, or null when any is not one 강화 기록 makes. */
export function cleanAsks(raw: unknown): Ask[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MOST_ASKS) return null;
  const out: Ask[] = [];
  for (const a of raw) {
    if (!a || typeof a !== "object") return null;
    const { path, params } = a as { path?: unknown; params?: unknown };
    if (typeof path !== "string" || !Object.hasOwn(ALLOWED, path)) return null;
    if (!params || typeof params !== "object" || Array.isArray(params)) return null;
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(params)) {
      if (!ALLOWED[path].includes(k) || typeof v !== "string" || !VALUE.test(v)) return null;
      clean[k] = v;
    }
    if (clean.count !== undefined && !/^\d{1,4}$/.test(clean.count)) return null;
    out.push({ path, params: clean });
  }
  return out;
}

/** "m12" → 12, the id the page knows a connected account by (lib/revenue/server.ts accountId). */
export const accountRow = (account: unknown): number | null => (typeof account === "string" && /^m\d{1,12}$/.test(account) ? Number(account.slice(1)) : null);

const KINDS: Record<string, ApiErrorKind> = { badKey: "badKey", quota: "quota", busy: "busy", failed: "failed" };

/** The error a refused answer stands for, as a browser key would have got it. */
export function errorOf(answer: { problem: string; code?: string }): ApiError {
  const code = answer.code ?? "";
  return new ApiError(CODE_KINDS[code] ?? KINDS[answer.problem] ?? "failed", code);
}

type Waiting = { ask: Ask; signal?: AbortSignal; ok: (body: unknown) => void; no: (e: unknown) => void };

/** An `Api` over one member account. `send` = the Server Action (passed in, so this file stays usable in tests). */
export function memberApi(account: string, send: Send): Api {
  const queue: Waiting[] = [];
  let sending = false;
  async function flush() {
    if (sending) return;
    sending = true;
    try {
      while (queue.length) {
        const batch = queue.splice(0, MOST_ASKS).filter((w) => {
          if (!w.signal?.aborted) return true;
          w.no(w.signal.reason);
          return false;
        });
        if (!batch.length) continue;
        let sent: Sent;
        try {
          sent = await send(account, batch.map((w) => w.ask));
        } catch {
          sent = "failed";
        }
        if (typeof sent === "string" || sent.length !== batch.length) {
          const e = new ApiError(sent === "limited" ? "quota" : "network", typeof sent === "string" ? sent : "");
          for (const w of batch) w.no(e);
          continue;
        }
        // A request given up while its batch was out is refused, not answered: its run has stopped (or its records were
        // wiped) and a late answer must not be saved (Codex review 2026-12-05).
        sent.forEach((answer, i) => {
          const w = batch[i];
          if (w.signal?.aborted) w.no(w.signal.reason);
          else if ("body" in answer) w.ok(answer.body);
          else w.no(errorOf(answer));
        });
      }
    } finally {
      sending = false;
    }
  }
  return {
    get<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
      if (signal?.aborted) return Promise.reject(signal.reason);
      return new Promise<T>((ok, no) => {
        queue.push({ ask: { path, params }, signal, ok: ok as (body: unknown) => void, no });
        // The requests started in the same turn go out together.
        queueMicrotask(() => void flush());
      });
    },
  };
}

let sender: Send | null = null;
/** The page registers the Server Action once; client.ts createApi uses it for a member key. */
export function registerMemberSender(send: Send) {
  sender = send;
}
export function memberSender(): Send {
  if (!sender) throw new ApiError("failed", "no sender");
  return sender;
}
