// Finds this week's Sunday Maple notice through the NEXON Open API and lists its images.
// The API only lists ongoing/upcoming events and refuses details of ended ones (400 OPENAPI00004, checked 2026-11-10),
// so this works only between the Friday announcement and the Sunday itself.
// Since late 2024 the benefits exist only inside the images; the hidden search text (`p.b_srch`, from 2026-10) holds
// just the big headings, not the benefit names.
import { nexonGet } from "@/lib/nexon/api";
import { pickSundayNotice, noticeImages, type EventNotice } from "./notice-parse";

export type SundayNotice = { id: number; title: string; url: string; images: string[] };

/** The running and upcoming event notices (one NEXON call). */
export async function eventNotices(): Promise<EventNotice[]> {
  return (await nexonGet<{ event_notice: EventNotice[] }>("notice-event", {})).event_notice ?? [];
}

/**
 * `events` = the list the Cron already asked for (it reads the same list for the season patch check, store.ts
 * checkPatches), so one run makes one call. If that call failed, the list is asked for once more here, as it was
 * when each part made its own call: a passing error there should not cost the week its notice.
 */
export async function findSundayNotice(sunday: string, events: Promise<EventNotice[]> = eventNotices()): Promise<SundayNotice | null> {
  const list = await events.catch(() => eventNotices());
  const hit = pickSundayNotice(list, sunday);
  if (!hit) return null;
  const detail = await nexonGet<{ contents: string }>("notice-event/detail", { notice_id: String(hit.notice_id) });
  return { id: hit.notice_id, title: hit.title, url: hit.url, images: noticeImages(detail.contents ?? "") };
}
