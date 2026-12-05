// Supabase client with the service role key: bypasses RLS, so it is used only on the server, where every query
// names its rows itself (Server Actions, the Cron, server-only libraries such as lib/auth/admin.ts and
// lib/rate-limit.ts). Never from a Client Component. It reads and writes every table and auth user of this project
// (only this site's data is in it), so it stays in env vars only (Vercel Sensitive + .env.local).
// "server-only": the build fails if a Client Component ever imports this file (Next handles the import itself).
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { retryUnauthorized } from "./retry-unauthorized";

let client: SupabaseClient | null = null;

/** Created on first use, so a missing key fails the job that needs it instead of the whole build. */
export function supabaseAdmin(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 설정되지 않았습니다.");
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    // The call is made at request time, through the fetch of then (Next's own on the server).
    global: { fetch: retryUnauthorized((input, init) => fetch(input, init), (path) => console.warn(`supabase 401, sent again: ${path}`)) },
  });
  return client;
}
