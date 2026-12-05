// Weekly Sunday Maple update, called by Vercel Cron (Authorization: Bearer CRON_SECRET).
// A route handler is required here because Cron can only call an HTTP path. Vercel runs Cron only on the
// Production deployment; on Preview, call it by hand with the same header.
// Schedule (vercel.json, UTC): Wed–Fri in the 10 · 11 · 13 · 15 · 18 · 20 o'clock KST hours, Sat–Sun 10 o'clock only
// as a safety net (Hobby fires anywhere inside the hour). Uploads: Fri 126, Thu 23, Wed 5, Mon 1, other days 0.
// Once a week is saved, later runs stop after one DB check. 86% of 160 notices (2023-08 ~ 2026-11, image upload
// times) came out at 10:00, mostly Friday but Wed/Thu before a holiday; the latest upload was 19:20, mostly
// Thursday evenings ahead of Friday 10:00
// (C:/dev/_work/maple-sunday-data/src/upload-times.json). A notice after a live show is caught the next morning.
// Every run is logged in sunday_cron_runs to see when Hobby Cron really fires; if it is too late, add an external
// trigger such as cron-job.org (user decision 2026-11-10).
// Reads this week's notice, saves it to sunday_weeks (published right away, or held for review) and marks the
// Sunday pages for refresh. Safe to run more than once: a published week is never overwritten.
// `?sunday=YYYY-MM-DD` reads another Sunday, but NEXON lists only ongoing/upcoming events (Friday ~ Sunday).
// `?dry=1` reads without saving (it still spends one CLOVA OCR call per image: 100 free a month).
// A week that already waits for review is not read again while its notice is the same (store.ts).
// The header is required in every environment, the dev server included: the route writes to the real database
// and spends OCR calls, so opening the URL by hand must not be enough (Codex review 2026-11-10).
// Every run first checks the season patch dates against the NEXON event notices (sunday_patches, store.ts
// checkPatches; `?dry=1` only reports), then, unless `?dry=1`, stores the prediction the pages show (sunday_predictions).
import { revalidateTag } from "next/cache";
import { bearerAuthorized } from "@/lib/bearer-auth";
import { readSunday } from "@/lib/sunday/auto-update";
import { upcomingSunday } from "@/lib/sunday/history";
import { SUNDAY_WEEKS_TAG } from "@/lib/sunday/live";
import { eventNotices, findSundayNotice } from "@/lib/sunday/notice";
import { alreadyDone, checkPatches, logPrediction, logRun, saveReading, waitingForReview } from "@/lib/sunday/store";
import type { SaveDecision } from "@/lib/sunday/stored";

export const maxDuration = 300;

type PatchResult = Awaited<ReturnType<typeof checkPatches>>;

/**
 * A real calendar date that falls on a Sunday. Any other day would be read and logged as a week of its own (no
 * notice's "이벤트 기간" ever matches it), and 2026-02-30 is not a day at all.
 */
function isSunday(ymd: string): boolean {
  const d = new Date(`${ymd}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === ymd && d.getUTCDay() === 0;
}

/** The run-log result for a season patch check worth a row: a write, or anything but "nothing changed". */
function patchNote(p: PatchResult): string | null {
  if (p.action === "write") return `patch-${p.patch.confirmed ? "confirmed" : "estimated"}`;
  if (p.action === "error") return "patch-error";
  return p.reason === "unchanged" ? null : `patch-${p.reason}`;
}

function patchDetail(p: PatchResult): string {
  if (p.action === "write") return [`${p.key} ${p.patch.date} (${p.basis})`, ...p.evidence.map((e) => `${e.title} ${e.start}~${e.end}`)].join(" · ");
  if (p.action === "error") return p.message;
  return p.date ?? "";
}

export async function GET(request: Request) {
  if (!bearerAuthorized(request, process.env.CRON_SECRET)) return new Response("Unauthorized", { status: 401 });

  const params = new URL(request.url).searchParams;
  const asked = params.get("sunday");
  if (asked && !/^\d{4}-\d{2}-\d{2}$/.test(asked)) {
    return Response.json({ error: "sunday must be YYYY-MM-DD" }, { status: 400 });
  }
  if (asked && !isSunday(asked)) {
    return Response.json({ error: "sunday must be a Sunday" }, { status: 400 });
  }
  const sunday = asked ?? upcomingSunday(new Date());
  const dry = params.get("dry") === "1";
  const started = Date.now();
  const now = new Date();
  // The patch first, so the prediction stored next already uses a date the notices moved or confirmed. A write or a
  // notice that does not fit the rule leaves a row in sunday_cron_runs, so nobody has to read the logs to see it.
  // The patch check and the notice lookup read the same list of event notices: asked for once per run. The empty
  // catch only marks the failure as seen; both readers still get it (and the lookup asks again, notice.ts).
  const events = eventNotices();
  events.catch(() => {});
  const patch = await checkPatches(now, dry, events);
  if (patch.action === "write" && !dry) revalidateTag(SUNDAY_WEEKS_TAG, { expire: 0 });
  const note = patchNote(patch);
  // The patch row and the prediction are written side by side: neither waits for the other, and neither ever throws.
  const [, prediction] = await Promise.all([
    !dry && note ? logRun(sunday, note, Date.now() - started, patchDetail(patch)) : null,
    dry ? null : logPrediction(now),
  ]);
  try {
    if (!dry) {
      const done = await alreadyDone(sunday);
      if (done) {
        await logRun(sunday, done.reason, Date.now() - started);
        return Response.json({ sunday, saved: done, prediction, patch });
      }
    }
    const notice = await findSundayNotice(sunday, events);
    if (!dry && notice) {
      const waiting = await waitingForReview(sunday, notice);
      if (waiting) {
        await logRun(sunday, waiting.reason, Date.now() - started, notice.title);
        return Response.json({ sunday, saved: waiting, prediction, patch });
      }
    }
    const reading = await readSunday(sunday, notice);
    const saved: SaveDecision | { action: "skip"; reason: "dry-run" } = dry
      ? { action: "skip", reason: "dry-run" }
      : await saveReading(reading);
    if (saved.action === "write" && saved.status === "auto") {
      // The pages render per request and read the rows through this tag; the next visit reads the new week.
      revalidateTag(SUNDAY_WEEKS_TAG, { expire: 0 });
    }
    await logRun(sunday, saved.action === "write" ? saved.status : saved.reason, Date.now() - started, reading.notice?.title);
    const { lines, ...rest } = reading;
    return Response.json({ ...rest, lineCount: lines.length, saved, prediction, patch });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("sunday cron failed", e);
    await logRun(sunday, "error", Date.now() - started, message);
    return Response.json({ sunday, error: message, patch }, { status: 502 });
  }
}
