// NEXON's event notice list (Open API notice-event), cached once for the pages that read it: the home page's news and
// 숨은 스펙업's running event skill. The Sunday Cron asks NEXON itself (lib/sunday/notice.ts), as it must see the list
// as it is now.
import "server-only";
import { unstable_cache } from "next/cache";
import { eventNotices } from "@/lib/sunday/notice";
import type { EventNotice } from "@/lib/sunday/notice-parse";

/** How long a read list is used: the shorter of what the two pages kept it before (home 30 min, spec 1 hour). */
export const EVENT_NOTICES_SECONDS = 30 * 60;
/** After a failed read, NEXON is not asked again for this long. */
const REST_MS = 2 * 60 * 1000;

/** A failed read, already logged where it happened (the NEXON error is its cause). */
export class ReadFailed extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
  }
}
/** Thrown instead of asking NEXON while resting after a failure. */
export class Resting extends ReadFailed {}

/**
 * `load` whose failure is logged once and thrown as ReadFailed; after one, it throws `Resting` for REST_MS without
 * asking again. Meant for the function given to unstable_cache: a thrown error is not cached, so without this every
 * request during a NEXON outage would ask again (and a stale entry's background refresh would too, once per request;
 * the stale list keeps being shown meanwhile). Kept per server instance.
 */
export function restAfterFailure<T>(what: string, load: () => Promise<T>): () => Promise<T> {
  let restUntil = 0;
  return async () => {
    if (Date.now() < restUntil) throw new Resting(`${what}: resting after a failed read`);
    try {
      return await load();
    } catch (e) {
      restUntil = Date.now() + REST_MS;
      console.error(`${what} read failed`, e);
      throw new ReadFailed(`${what} read failed`, e);
    }
  };
}

/** A notice with what the pages use (the home page's carousel adds the picture). */
export type EventRow = EventNotice & { thumbnail_url?: string };

const trim = (list: (EventNotice & { thumbnail_url?: string })[]): EventRow[] =>
  list.map((n) => ({
    title: n.title,
    url: n.url,
    notice_id: n.notice_id,
    date: n.date,
    thumbnail_url: n.thumbnail_url,
    date_event_start: n.date_event_start,
    date_event_end: n.date_event_end,
  }));

/** The running and upcoming event notices, cached EVENT_NOTICES_SECONDS. A failure is thrown (and not cached). */
export const eventNoticeList: () => Promise<EventRow[]> = unstable_cache(
  restAfterFailure("event notices", async () => trim(await eventNotices())),
  ["nexon-event-notices"],
  { revalidate: EVENT_NOTICES_SECONDS }
);
