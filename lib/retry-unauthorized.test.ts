import assert from "node:assert/strict";
import test from "node:test";
import { retryUnauthorized } from "./retry-unauthorized.ts";

const URL_ = "https://example.supabase.co/rest/v1/income_days?user_id=eq.someone";
type Call = { input: unknown; init: RequestInit | undefined };

/** A fetch that answers with these statuses in turn, and keeps what it was asked. */
function fake(statuses: number[]) {
  const calls: Call[] = [];
  const send = (async (input: unknown, init?: RequestInit) => {
    calls.push({ input, init });
    const status = statuses[calls.length - 1];
    return new Response(status === 204 ? null : JSON.stringify({ status }), { status });
  }) as typeof fetch;
  return { send, calls };
}

/**
 * What Next does around fetch while a page is rendered: a GET without a signal is asked once, and everyone who
 * asks it again gets a copy of that answer; each copy is one half of a split body, the other half is kept.
 */
function remembering(send: typeof fetch): typeof fetch {
  const kept = new Map<string, Promise<Response>>();
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (init?.signal || (method !== "GET" && method !== "HEAD")) return send(input, init);
    const key = `${method} ${String(input)}`;
    if (!kept.has(key)) kept.set(key, send(input, init));
    const whole = await kept.get(key)!;
    const copy = whole.clone();
    return copy;
  }) as typeof fetch;
}

test("a 401 is sent once more with the same request, and the second answer is the one given", async () => {
  const { send, calls } = fake([401, 200]);
  const seen: string[] = [];
  const init = { method: "POST", body: "{}", headers: { apikey: "k" } };
  const res = await retryUnauthorized(send, (path) => seen.push(path))(URL_, init);
  assert.equal(res.status, 200);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].input, URL_);
  const { signal, ...rest } = calls[1].init ?? {};
  assert.deepEqual(rest, init);
  assert.ok(signal instanceof AbortSignal);
  // Only the path is told: the query names the member.
  assert.deepEqual(seen, ["/rest/v1/income_days"]);
});

test("the signal the request came with is the one it is sent again with", async () => {
  const { send, calls } = fake([401, 200]);
  const { signal } = new AbortController();
  await retryUnauthorized(send)(URL_, { signal });
  assert.equal(calls[1].init?.signal, signal);
});

test("a key that is really wrong fails after one more try; any other answer is not sent again", async () => {
  const wrong = fake([401, 401, 200]);
  assert.equal((await retryUnauthorized(wrong.send)(URL_)).status, 401);
  assert.equal(wrong.calls.length, 2);
  for (const status of [200, 204, 404, 409, 500]) {
    const once = fake([status, 200]);
    assert.equal((await retryUnauthorized(once.send)(URL_)).status, status);
    assert.equal(once.calls.length, 1);
  }
});

test("a Request is not sent twice: its body can be read once", async () => {
  const { send, calls } = fake([401, 200]);
  const res = await retryUnauthorized(send)(new Request(URL_, { method: "POST", body: "{}" }));
  assert.equal(res.status, 401);
  assert.equal(calls.length, 1);
});

test("a 401 whose body never ends does not hold the second try", async () => {
  const calls: Call[] = [];
  const send = (async (input: unknown, init?: RequestInit) => {
    calls.push({ input, init });
    if (calls.length > 1) return new Response("{}", { status: 200 });
    // Some bytes, then nothing: the stream is never closed.
    return new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode("{")) }), { status: 401 });
  }) as typeof fetch;
  for (const through of [send, remembering(send)]) {
    calls.length = 0;
    assert.equal((await retryUnauthorized(through)(URL_)).status, 200);
    assert.equal(calls.length, 2);
  }
});

test("while a page is rendered: the kept 401 is not what comes back, and nothing waits on its body", async () => {
  for (const method of ["GET", "HEAD"]) {
    const { send, calls } = fake([401, 200]);
    const res = await retryUnauthorized(remembering(send))(URL_, { method });
    assert.equal(res.status, 200, method);
    assert.equal(calls.length, 2, `${method}: asked again for real`);
  }
  // Two readers of one thing in one render, the first answer a 401: each gets its own second try.
  const { send, calls } = fake([401, 200, 200]);
  const guarded = retryUnauthorized(remembering(send));
  const both = await Promise.all([guarded(URL_), guarded(URL_)]);
  assert.deepEqual(both.map((r) => r.status), [200, 200]);
  assert.equal(calls.length, 3);
});
