// A piece of a week's Sunday notice picture for the home tile (lib/sunday/art.ts), cut from NEXON's picture on the
// server: the tile needs about 36 KB of it instead of the 700 KB PNG. A route handler because it answers with an
// image, not data. Only weeks the site recorded, only their checked NEXON address, and only the version the page asks
// for (`v`), so each week has two answers at most; the CDN keeps them, and a new picture for a week is a new `v`.
// Any other query value would be a new CDN entry and a new trip to NEXON, so the address must be exactly what artSrc
// builds; the trips that still reach here are counted per visitor, and the picture is read with a size cap.
import sharp from "sharp";
import { allowAttempt, clientIp } from "@/lib/rate-limit";
import { artRect, artVersion, isArtPart } from "@/lib/sunday/art";
import { loadSundayWeeks } from "@/lib/sunday/live";
import { readPicture } from "@/lib/nexon/read-picture";
import { nexonUrl } from "@/lib/nexon/url";

const notFound = () => new Response("Not found", { status: 404 });
const PARAMS = ["week", "part", "v"];
const MAX_PIXELS = 50_000_000;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.size !== PARAMS.length || [...params.keys()].some((k) => !PARAMS.includes(k))) return notFound();
  const week = params.get("week") ?? "";
  const part = params.get("part");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || !isArtPart(part)) return notFound();
  const src = ((await loadSundayWeeks()).find((w) => w.date === week)?.images ?? []).map(nexonUrl).find(Boolean);
  if (!src || params.get("v") !== artVersion(src)) return notFound();
  if (!(await allowAttempt([{ name: "sunday-art", value: await clientIp(), max: 30, windowSeconds: 600 }]))) {
    return new Response("Too many requests", { status: 429, headers: { "cache-control": "no-store", "retry-after": "600" } });
  }

  try {
    const res = await fetch(src, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
    if (!res.ok) throw new Error(`picture ${res.status}`);
    const image = sharp(await readPicture(res), { limitInputPixels: MAX_PIXELS });
    const { width = 0, height = 0 } = await image.metadata();
    const rect = artRect(part, width, height);
    if (!rect) throw new Error(`picture ${width}x${height} too small`);
    const body = await image.extract(rect).webp({ quality: 82 }).toBuffer();
    return new Response(new Uint8Array(body), {
      headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, s-maxage=31536000, immutable" },
    });
  } catch (e) {
    console.error("sunday art failed", week, part, e);
    return new Response("Picture unavailable", { status: 502, headers: { "cache-control": "no-store" } });
  }
}
