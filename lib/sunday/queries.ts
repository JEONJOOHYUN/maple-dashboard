// The Sunday tables' reads, written once. The pages read them through the public client and cache them (live.ts);
// the Cron reads them fresh through the service-role client (store.ts). Each caller awaits the query and handles
// `error` its own way, so only what is asked lives here, not what a failure means.
import type { SupabaseClient } from "@supabase/supabase-js";

/** Published weeks (the rows mergeStored adds to the bundled history), oldest first. */
export const publishedWeeksQuery = (db: SupabaseClient) =>
  db.from("sunday_weeks").select("sunday, notice_id, special, items, updated_at, images").in("status", ["auto", "confirmed"]).order("sunday");

/** Season patch dates the Cron found in the event notices (patches.ts), oldest first. */
export const patchesQuery = (db: SupabaseClient) => db.from("sunday_patches").select("season_key, date, season, confirmed").order("date");

/** The newest `limit` foundation-model score rows of `model`, newest first. */
export const mlScoresQuery = (db: SupabaseClient, model: string, limit: number) =>
  db.from("sunday_ml_scores").select("sunday, model, data_end, data_hash, scores").eq("model", model).order("sunday", { ascending: false }).limit(limit);
