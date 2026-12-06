// A piece of a week's Sunday notice picture for the home tile (lib/sunday/art.ts), cut from NEXON's picture on the
// server: the tile needs about 45 KB of it instead of the 700 KB PNG. A route handler because it answers with an
// image, not data. Only weeks the site recorded, only their checked NEXON address, and only the version the page asks
// for (`v`), so each week has two answers at most; the CDN keeps them, and a new picture for a week is a new `v`.
import sharp from "sharp";
import { artRect, artVersion, isArtPart } from "@/lib/sunday/art";
import { loadSundayWeeks } from "@/lib/sunday/live";
import { nexonUrl } from "@/lib/nexon/url";

const notFound = () => new Response("Not found", { status: 404 });

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const week = params.get("week") ?? "";
  const part = params.get("part");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || !isArtPart(part)) return notFound();
  const src = ((await loadSundayWeeks()).find((w) => w.date === week)?.images ?? []).map(nexonUrl).find(Boolean);
  if (!src || params.get("v") !== artVersion(src)) return notFound();

  try {
    const res = await fetch(src, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
    if (!res.ok) throw new Error(`picture ${res.status}`);
    const image = sharp(Buffer.from(await res.arrayBuffer()));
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
