// Reads a NEXON notice picture (the Sunday home tile pieces, the weekly OCR) with a size cap. The addresses are
// NEXON's own, but a picture is still read into memory whole, so a reply far past a notice picture is refused, and
// one without a length (chunked) is cut off as soon as it passes the cap.

/** NEXON's notice pictures are about 0.7 MB; anything far past that is not one. */
export const PICTURE_MAX_BYTES = 8 * 1024 * 1024;

export async function readPicture(res: Response, max = PICTURE_MAX_BYTES): Promise<Buffer> {
  if (Number(res.headers.get("content-length") ?? 0) > max) throw new Error("picture too large");
  const reader = res.body?.getReader();
  if (!reader) throw new Error("picture without a body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new Error("picture too large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
