// NEXON's notices for the home page: four lists of the Open API, read with our own key on the server.
// The lists change a few times a day at most, so they are cached for half an hour: four calls each time, about 190
// a day, well inside a development-stage key's 1,000. The event list is the one 숨은 스펙업 reads too, so it comes
// from their shared cache (lib/nexon/event-notices.ts). A failed read never breaks the page: it shows without news,
// and NEXON is not asked again for a couple of minutes.
import "server-only";
import { unstable_cache } from "next/cache";
import { nexonGet } from "@/lib/nexon/api";
import { EVENT_NOTICES_SECONDS, ReadFailed, eventNoticeList, restAfterFailure, type EventRow } from "@/lib/nexon/event-notices";
import { shapeNews, type HomeNews, type RawNews, type RawNotice } from "./news-parse";

/** Only what the page uses is kept in the cache. */
const trim = (list: (RawNotice | EventRow)[] | undefined): RawNotice[] =>
  (Array.isArray(list) ? list : []).slice(0, 20).map((n) => ({
    title: n.title,
    url: n.url,
    notice_id: n.notice_id,
    date: n.date,
    thumbnail_url: n.thumbnail_url,
    date_event_start: n.date_event_start ?? undefined,
    date_event_end: n.date_event_end ?? undefined,
    date_sale_start: "date_sale_start" in n ? n.date_sale_start : undefined,
    date_sale_end: "date_sale_end" in n ? n.date_sale_end : undefined,
  }));

// The lists are cached as they came: what is "still on" depends on the day, which is worked out per request.
// A failed read throws, and a thrown error is not cached.
const loadOthers = unstable_cache(
  // Asked together: nexonGet already spaces request starts by the key's rate (lib/nexon/api.ts), so three at once
  // stay well inside it, and the page waits for the slowest list instead of the sum of all.
  restAfterFailure("home news", async (): Promise<Omit<RawNews, "event">> => {
    const [notice, update, cashshop] = await Promise.all([
      nexonGet<{ notice: RawNotice[] }>("notice", {}),
      nexonGet<{ update_notice: RawNotice[] }>("notice-update", {}),
      nexonGet<{ cashshop_notice: RawNotice[] }>("notice-cashshop", {}),
    ]);
    return { notice: trim(notice.notice), update: trim(update.update_notice), cashshop: trim(cashshop.cashshop_notice) };
  }),
  // "-v3": the event list moved to the shared cache.
  ["home-news-v3"],
  { revalidate: EVENT_NOTICES_SECONDS },
);

export async function loadHomeNews(now: Date): Promise<HomeNews | null> {
  try {
    const [others, event] = await Promise.all([loadOthers(), eventNoticeList()]);
    return shapeNews({ ...others, event: trim(event) }, now);
  } catch (e) {
    // A NEXON failure was logged where it happened (and so is not again while resting): anything else is logged here.
    if (!(e instanceof ReadFailed)) console.error("home news failed", e);
    return null;
  }
}
