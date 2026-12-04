import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "./client.ts";
import { MOST_ASKS, accountRow, cleanAsks, memberApi, type Ask, type Sent } from "./member-api.ts";

test("only the requests 강화 기록 makes pass the server's check", () => {
  const day = { path: "history/starforce", params: { count: "1000", date: "2026-12-01" } };
  assert.deepEqual(cleanAsks([day, { path: "character/list", params: {} }]), [day, { path: "character/list", params: {} }]);
  assert.equal(cleanAsks([{ path: "character/basic", params: { ocid: "x" } }]), null, "a path 강화 기록 does not ask");
  assert.equal(cleanAsks([{ path: "history/starforce", params: { date: "2026-12-01", world: "x" } }]), null, "a parameter it does not send");
  assert.equal(cleanAsks([{ path: "history/starforce", params: { count: "99999", date: "2026-12-01" } }]), null);
  assert.equal(cleanAsks([{ path: "id", params: { character_name: "a b" } }]), null, "no spaces or controls in values");
  assert.ok(cleanAsks([{ path: "history/cube", params: { count: "1000", cursor: "aXNOZXh0+/A=" } }]), "NEXON cursor");
  assert.equal(cleanAsks([]), null);
  assert.equal(cleanAsks(Array.from({ length: MOST_ASKS + 1 }, () => day)), null);
  assert.equal(accountRow("m12"), 12);
  assert.equal(accountRow("12"), null);
  assert.equal(accountRow("m1x"), null);
});

test("requests made at once go in one call, the next ones after it, each answered in its place", async () => {
  const calls: Ask[][] = [];
  const send = async (_account: string, asks: Ask[]): Promise<Sent> => {
    calls.push(asks);
    return asks.map((a) => (a.params.date === "bad" ? { problem: "failed", code: "OPENAPI00004" } : { body: a.params.date }));
  };
  const api = memberApi("m3", send);
  const days = ["2026-12-01", "2026-12-02", "bad"];
  const answers = await Promise.allSettled(days.map((d) => api.get("history/starforce", { date: d })));
  assert.equal(calls.length, 1);
  assert.deepEqual(answers.slice(0, 2).map((a) => a.status === "fulfilled" && a.value), ["2026-12-01", "2026-12-02"]);
  const third = answers[2];
  assert.ok(third.status === "rejected" && third.reason instanceof ApiError && third.reason.kind === "param", "NEXON's own code, as a browser key would get it");
  // More than one call's worth: split.
  await Promise.all(Array.from({ length: MOST_ASKS + 5 }, (_, i) => api.get("history/starforce", { date: `d${i}` })));
  assert.deepEqual(calls.slice(1).map((c) => c.length), [MOST_ASKS, 5]);
});

test("a call refused as a whole fails each request in it (too many → quota)", async () => {
  const api = memberApi("m3", async () => "limited");
  await assert.rejects(api.get("character/list", {}), (e: unknown) => e instanceof ApiError && e.kind === "quota");
  const gone = memberApi("m3", async () => "guest");
  await assert.rejects(gone.get("character/list", {}), (e: unknown) => e instanceof ApiError && e.kind === "network");
});

test("a request given up while its batch was out is refused, not answered (its run stopped or its records were wiped)", async () => {
  let release: () => void = () => {};
  const out = new Promise<void>((ok) => (release = ok));
  const api = memberApi("m3", async (_a, asks) => {
    await out;
    return asks.map(() => ({ body: "late" }));
  });
  const stop = new AbortController();
  const asked = api.get("history/starforce", { date: "2026-12-01" }, stop.signal);
  await new Promise((r) => setTimeout(r, 0));
  stop.abort(new Error("stopped"));
  release();
  await assert.rejects(asked, /stopped/);
});
