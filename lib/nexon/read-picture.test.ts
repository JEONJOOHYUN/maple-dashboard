import assert from "node:assert/strict";
import { test } from "node:test";
import { readPicture } from "./read-picture.ts";

const chunked = (sizes: number[]) =>
  new Response(new ReadableStream({ start(c) { for (const n of sizes) c.enqueue(new Uint8Array(n)); c.close(); } }));

test("readPicture reads a picture under the cap whole", async () => {
  assert.equal((await readPicture(chunked([3, 4]), 10)).byteLength, 7);
});

test("readPicture refuses a declared length over the cap before reading", async () => {
  const res = new Response(new Uint8Array(4), { headers: { "content-length": "11" } });
  await assert.rejects(readPicture(res, 10), /too large/);
});

test("readPicture cuts a reply without a length as soon as it passes the cap", async () => {
  await assert.rejects(readPicture(chunked([6, 6, 6]), 10), /too large/);
});
