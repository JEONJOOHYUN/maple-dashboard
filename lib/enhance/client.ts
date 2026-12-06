// Browser only. NEXON Open API called straight from the visitor's browser with the visitor's own key:
// the history ("확률 정보") endpoints only return the key owner's account, and the key must not reach our server
// (handoff 2026-11-11). CORS: open.api.nexon.com answers preflights for x-nxopen-api-key (checked 2026-11-12).
//
// Visitors are told to register a service-stage application (500 calls per second, 20,000,000 per day), so calls
// start close together. A development-stage key allows 5 per second and 1,000 per day: the first "too many requests"
// answer drops this key to that pace, and the browser remembers it for the key.
import { BASE, FAST, KEY_HEADER, REFUSED_RETRIES, SLOW, characterEntries, kindOf, pacerPool, refusedWait, unlessGivenUp, type RawCharacterList } from "../nexon/open-api.ts";
import { fingerprint } from "../ev/luck.ts";
import type { FoundItem } from "./items.ts";

/** A refusal while this few requests were started in the last second can only be a development-stage key. */
const SURELY_DEV = 100;

const paceKey = (account: string) => `enhance:pace:${account}`;
function knownSlow(account: string | undefined): boolean {
  try {
    return !!account && localStorage.getItem(paceKey(account)) === "slow";
  } catch {
    return false;
  }
}
function rememberSlow(account: string | undefined) {
  try {
    if (account) localStorage.setItem(paceKey(account), "slow");
  } catch {
    // Storage blocked: the key is simply tried fast again next visit.
  }
}
/** Forget the pace remembered for a key (when the key and its records are deleted). */
export function forgetPace(account: string) {
  try {
    localStorage.removeItem(paceKey(account));
  } catch {
    // nothing to forget
  }
}

/** badKey = wrong or revoked key · quota = call limit · param = a value NEXON does not take (a day past what it keeps …) · busy = maintenance. */
export type ApiErrorKind = "badKey" | "quota" | "param" | "busy" | "network" | "failed";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly code: string;
  constructor(kind: ApiErrorKind, code = "") {
    super(`${kind} ${code}`.trim());
    this.name = "ApiError";
    this.kind = kind;
    this.code = code;
  }
}

export type Api = { get<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> };

/**
 * One line of request starts per key for the whole page (retries too), so a burst can never pass the pace of the
 * key's stage: the star force and potential syncs, the 통찰력 and world lookups each make their own Api, and with a
 * line each a development-stage key was asked up to five times its pace. The fast pace is counted over a whole
 * second rather than spaced by a few ms each: timers are too coarse for that. A line nobody used for a while is
 * dropped; what was learnt about the key's pace is kept apart (slowLines), as on the server (lib/homework/server.ts).
 */
const lineOf = pacerPool(FAST, 10 * 60_000);
/** The lines whose key was refused the fast pace. */
const slowLines = new Set<string>();

/** The line's name for a key: a short hash, so the key itself is not kept as a name (a collision only shares a line). */
const lineId = (key: string) => fingerprint(Array.from(key, (c) => c.charCodeAt(0)));

/** The key's line at the pace it is known to take. Looked up for every start, so a line in use is never dropped. */
function lineFor(id: string) {
  const line = lineOf(id);
  if (slowLines.has(id)) line.limitTo(SLOW);
  return line;
}

/** `account` = the key's id: with it the pace found for this key is remembered across visits. */
export function createApi(key: string, account?: string): Api {
  const id = lineId(key);
  if (knownSlow(account)) slowLines.add(id);

  const api: Api = {
    async get<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
      const url = `${BASE}/${path}?${new URLSearchParams(params)}`;
      for (let attempt = 0; ; attempt++) {
        const line = lineFor(id);
        await line.turn(signal);
        let res: Response;
        try {
          res = await fetch(url, { headers: { [KEY_HEADER]: key }, cache: "no-store", signal });
        } catch (e) {
          if (signal?.aborted) throw e;
          throw new ApiError("network");
        }
        if (res.ok) return (await res.json()) as T;
        const body = (await res.json().catch(() => null)) as { error?: { name?: string } } | null;
        const code = body?.error?.name ?? "";
        // "param" is kept: a day outside what NEXON keeps is told apart on the page.
        const kind: ApiErrorKind = kindOf(res.status, code, true);
        // Refused: from here on the development-stage pace. It is remembered for the key only when it cannot have
        // been a service-stage key going over 500 a second (another tab fetching with the same key).
        if (kind === "quota" && !slowLines.has(id)) {
          slowLines.add(id);
          if (line.recent(1000) <= SURELY_DEV) rememberSlow(account);
          line.limitTo(SLOW);
        }
        // The per-second limit clears in a second (another tab may be calling too); the daily one does not,
        // so the line waits and the call is tried twice more before giving up.
        if (kind === "quota" && attempt < REFUSED_RETRIES) {
          line.backOff(refusedWait(attempt));
          continue;
        }
        throw new ApiError(kind, code);
      }
    },
  };
  keyOf.set(api, key);
  return api;
}

/** Which key an Api calls with, for answers shared by key (characterList). */
const keyOf = new WeakMap<Api, string>();
/** How long one character/list answer serves every caller of the same key. */
const LIST_KEEP_MS = 5 * 60_000;
const lists = new Map<string, { at: number; body: Promise<RawCharacterList> }>();

/**
 * The key's character/list, one call for every caller while the page is open: the key check, the key's name, the
 * worlds · jobs of 강화 기록 and the account lists of 보스 수익 all ask it, often at once. An answer serves for
 * LIST_KEEP_MS; a failure is not kept, so the next caller asks again. The call is shared, so it is not tied to one
 * caller's signal: a caller that gives up is told at once and the call goes on for the others.
 */
export function characterList(api: Api, signal?: AbortSignal): Promise<RawCharacterList> {
  const key = keyOf.get(api);
  if (key === undefined) return api.get<RawCharacterList>("character/list", {}, signal);
  let kept = lists.get(key);
  if (!kept || Date.now() - kept.at >= LIST_KEEP_MS) {
    const body = api.get<RawCharacterList>("character/list", {});
    const mine = (kept = { at: Date.now(), body });
    lists.set(key, mine);
    body.catch(() => {
      if (lists.get(key) === mine) lists.delete(key);
    });
  }
  return unlessGivenUp(kept.body, signal);
}

/**
 * Every row of one KST day from a history endpoint ("history/starforce" → "starforce_history" …).
 * More than 1,000 a day comes in pages (the cursor stays inside the day).
 */
export async function fetchHistoryDay<T>(api: Api, path: string, listKey: string, date: string, signal?: AbortSignal): Promise<T[]> {
  const out: T[] = [];
  let cursor = "";
  for (let page = 0; page < 100; page++) {
    const body = await api.get<Record<string, unknown>>(path, cursor ? { count: "1000", cursor } : { count: "1000", date }, signal);
    const list = body[listKey];
    if (Array.isArray(list)) out.push(...(list as T[]));
    cursor = typeof body.next_cursor === "string" ? body.next_cursor : "";
    if (!cursor) break;
  }
  return out;
}

type RawEquip = { item_name?: string; item_icon?: string; item_equipment_part?: string; item_base_option?: { base_equipment_level?: number } };
type RawEquipment = Record<string, unknown>;
const EQUIP_LISTS = ["item_equipment", "item_equipment_preset_1", "item_equipment_preset_2", "item_equipment_preset_3", "dragon_equipment", "mechanic_equipment"];

/** Level, icon and slot of everything a character wears (all presets), by item name. Two calls. */
export async function fetchEquipment(api: Api, character: string, signal?: AbortSignal): Promise<Record<string, FoundItem>> {
  const { ocid } = await api.get<{ ocid?: string }>("id", { character_name: character }, signal);
  if (!ocid) return {};
  const raw = await api.get<RawEquipment>("character/item-equipment", { ocid }, signal);
  const out: Record<string, FoundItem> = {};
  for (const list of EQUIP_LISTS) {
    const items = raw[list];
    if (!Array.isArray(items)) continue;
    for (const it of items as RawEquip[]) {
      const level = it.item_base_option?.base_equipment_level;
      if (!it.item_name || typeof level !== "number" || level <= 0) continue;
      // Icons are only ever shown from NEXON's own host.
      const icon = typeof it.item_icon === "string" && it.item_icon.startsWith("https://open.api.nexon.com/") ? it.item_icon : "";
      out[it.item_name] = { level, icon, part: it.item_equipment_part ?? "" };
    }
  }
  return out;
}

// The answer's shape lives with the other NEXON details (lib/nexon/open-api.ts); re-exported for the callers here.
export type { RawCharacterList };

// The maps below read every named entry, with or without an id (unlike listedOf, which needs one to ask about a
// character): a name is enough to name a key or to know a character's world.

/** The highest-level character of the account (the first one on a tie), "" when there is none. */
export function mainCharacter(body: RawCharacterList): string {
  let name = "";
  let level = -1;
  for (const c of characterEntries(body)) {
    const lv = typeof c.character_level === "number" ? c.character_level : 0;
    if (c.character_name && lv > level) {
      name = c.character_name;
      level = lv;
    }
  }
  return name;
}

/** What a remembered key is called in the list: the account's main character. One call (checked 2026-11-12: 66 characters in one answer). */
export async function fetchMainCharacter(api: Api, signal?: AbortSignal): Promise<string> {
  return mainCharacter(await characterList(api, signal));
}

/** Character → the world it is in today. */
export function characterWorldsOf(body: RawCharacterList): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of characterEntries(body)) if (c.character_name && c.world_name) out[c.character_name] = c.world_name;
  return out;
}

/** Character → its job (e.g. "제논"). */
function characterClassesOf(body: RawCharacterList): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of characterEntries(body)) if (c.character_name && c.character_class) out[c.character_name] = c.character_class;
  return out;
}

/** Character → its id for the per-character endpoints. */
export function characterIdsOf(body: RawCharacterList): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of characterEntries(body)) if (c.character_name && c.ocid) out[c.character_name] = c.ocid;
  return out;
}

/** The account's characters: where each is today and its id. One call (the same answer as fetchMainCharacter's). */
export async function fetchCharacters(api: Api, signal?: AbortSignal): Promise<{ worlds: Record<string, string>; ocids: Record<string, string>; classes: Record<string, string> }> {
  const body = await characterList(api, signal);
  return { worlds: characterWorldsOf(body), ocids: characterIdsOf(body), classes: characterClassesOf(body) };
}

/** 통찰력 level of one character (0 when it has none yet). One call. */
export async function fetchInsight(api: Api, ocid: string, signal?: AbortSignal): Promise<number> {
  const body = await api.get<{ insight_level?: number | null }>("character/propensity", { ocid }, signal);
  return typeof body.insight_level === "number" ? body.insight_level : 0;
}

/** Short id for one key (one NEXON account) so records of different keys never mix. Not reversible. */
export async function accountId(key: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`maple-enhance:${key}`));
  return [...new Uint8Array(hash).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
