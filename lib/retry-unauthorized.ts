// Supabase's gateway now and then answers 401 to a request whose key is right: in a day's logs about one request
// in eighty, on every table read with the service key, while the requests beside it went through. A page that
// reads five things at once then fails a few times in a hundred.
//
// A 401 is given before anything is run, so the request is safe to send again whatever its method. Once: a key
// that is really wrong still fails, one request later.
export function retryUnauthorized(send: typeof fetch, onRetry?: (path: string) => void): typeof fetch {
  return async (input, init) => {
    const first = await send(input, init);
    // A Request carries a body that can be read once; supabase-js sends a URL and a string.
    if (first.status !== 401 || input instanceof Request) return first;
    // The few bytes of the refusal are read away, and not waited for: a body that never ends must not hold the
    // second try. Read, not cancelled: while a page is rendered Next hands out one half of a split body and keeps
    // the other, and cancelling one half waits for the half nobody reads.
    void first.text().catch(() => undefined);
    onRetry?.(new URL(String(input)).pathname);
    // While a page is rendered Next answers a repeated GET with the answer it already has, the 401 included. A
    // signal is its way of asking for a request of one's own.
    return send(input, { ...init, signal: init?.signal ?? new AbortController().signal });
  };
}
