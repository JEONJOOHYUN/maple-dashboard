// Boss money by the day it was earned (public.income_boss, migration 017). The boss revenue page only knows this
// week and forgets it at the reset; here every cleared boss of the characters the member follows is kept with the
// day it was cleared and what it came to, so the calendar of 내 수익 can show it for good.
//  · What: the scheduler says a boss is cleared for the week (a monthly one for the month). The day is found by
//    asking for past days (lib/income/clear-day.ts) once, then kept.
//  · How much: the same numbers as the boss revenue page (lib/revenue/calc.ts bossMoney) with the member's party
//    sizes, checked drops and prices. They follow the settings while the boss's week lasts and stay as they are after.
//  · When: whenever the member opens boss revenue, 내 수익 or the home page (`syncBoss`, through lib/income/sync.ts), and after a change of the settings
//    (`repriceBoss`, no call to NEXON). Last week is closed once (`boss_closed`): its clears made after the last visit
//    are still asked for, NEXON answering for 14 days.
import "server-only";
import { addDays, kstDate } from "@/lib/kst";
import { LOOK_BACK_DAYS } from "@/lib/homework/thin";
import { bossKey, bossMoney, bossRows, lastWeekDate, typedPrices, weekId, type BossRow, type MoneyTerms, type SchedulerState } from "@/lib/revenue/calc";
import { accountsOf, followedOf, pastDay, readSettings, statesOf, type Owned } from "@/lib/revenue/server";
import type { Settings } from "@/lib/revenue/settings";
import { siteValues } from "@/lib/site-values/server";
import { crystalTable, rewardPrices } from "@/lib/site-values/revenue";
import type { SiteValues } from "@/lib/site-values/values";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { weekOf } from "./calc";
import { dayOf, narrow, probeDay, settled, spanOf, type Span } from "./clear-day";
import { pricesNow, readIncomeSettings } from "./server";
import type { BossSync } from "./sync-gate";

/** Past days asked for one character in one go: a week takes three, two periods at once a few more. */
const MAX_PROBES = 10;
const MAX_ROWS = 1000;

const COLUMNS = "period, ocid, boss, difficulty, day, name, party, crystal, loot, won_per_eok";
type Row = { period: string; ocid: string; boss: string; difficulty: string; day: string; name: string; party: number; crystal: number; loot: number; won_per_eok: number };
const rowKey = (period: string, ocid: string, boss: string) => `${period}|${ocid}|${boss}`;

/** The rows kept for these periods, by period · character · boss. null = not readable. */
async function rowsOf(memberId: string, periods: string[]): Promise<Map<string, Row> | null> {
  const db = supabaseAdmin();
  // A period at a time: one holds at most the followed characters × their bosses, under what one call answers.
  const found = await Promise.all([...new Set(periods)].map((p) => db.from("income_boss").select(COLUMNS).eq("user_id", memberId).eq("period", p).limit(MAX_ROWS)));
  if (found.some((f) => f.error)) return null;
  const out = new Map<string, Row>();
  for (const f of found)
    for (const r of f.data as Row[]) out.set(rowKey(r.period, r.ocid, r.boss), { ...r, crystal: Number(r.crystal), loot: Number(r.loot) });
  return out;
}

/**
 * The terms the money of a boss is worked out with, by the week it was cleared in: the settings as they are, with
 * that week's checked drops — the settings keep one week's, so a boss of another week has none.
 */
function termsBy(settings: Settings, values: SiteValues): (week: string) => MoneyTerms {
  const base = { party: settings.party, prices: { ...rewardPrices(values), ...typedPrices(settings.prices) }, crystals: crystalTable(values), withMaterial: settings.material, fee: settings.fee };
  const marked: MoneyTerms = { ...base, marks: settings.got.marks };
  const bare: MoneyTerms = { ...base, marks: {} };
  return (week) => (week === settings.got.week ? marked : bare);
}

type Boss = Pick<BossRow, "boss" | "diff" | "key">;
/** What a cleared boss came to for the character, as the boss revenue page counts it: the crystal's share, and the drops with the personal material. */
function amounts(ocid: string, r: Boss, terms: MoneyTerms): Pick<Row, "party" | "crystal" | "loot"> {
  const m = bossMoney(ocid, r, terms);
  return { party: m.party, crystal: m.share, loot: m.drops + m.material };
}
const sameMoney = (a: Row, b: Pick<Row, "party" | "crystal" | "loot" | "won_per_eok">) => a.party === b.party && a.crystal === b.crystal && a.loot === b.loot && a.won_per_eok === b.won_per_eok;

const clearedIn = (state: SchedulerState, r: BossRow): boolean =>
  (state.boss_contents ?? []).some((b) => b.content_name === r.boss && b.complete_flag === "true" && (b.cycle === "bossMonthly") === r.monthly);

/** A cleared boss that has no row yet, with the day it was cleared once that is found (null = not yet, or lost). */
type Clear = { ocid: string; r: BossRow; period: string; day: string | null };

/**
 * The cleared bosses in `states` that are not kept yet (the schedulers as `hi` ended, or now when `hi` is today),
 * each with the day it was cleared, looked for among the past days. `whole` = every character answered and every
 * clear has its day or is known to be lost (false: a day was not ready or a call failed — the next visit goes on).
 */
async function newClears(
  memberId: string,
  owned: Owned,
  states: Record<string, SchedulerState | null>,
  at: { hi: string; week: string; earliest: string; monthlyOnly?: boolean },
  rows: Map<string, Row>
): Promise<{ clears: Clear[]; whole: boolean }> {
  const month = at.hi.slice(0, 7);
  const monthFirst = `${month}-01`;
  let whole = true;
  const clears = await Promise.all(
    Object.entries(states).map(async ([ocid, state]): Promise<Clear[]> => {
      const mine = owned.get(ocid);
      if (!state || !mine) {
        whole = false;
        return [];
      }
      const unknown: { clear: Clear; span: Span }[] = [];
      for (const r of bossRows(state)) {
        if (!r.done || (at.monthlyOnly && !r.monthly)) continue;
        const period = r.monthly ? month : at.week;
        if (rows.has(rowKey(period, ocid, r.boss))) continue;
        // A weekly boss was cleared in its week; a monthly one in its month, as far back as NEXON still answers.
        const span = r.monthly ? spanOf(monthFirst > at.earliest ? monthFirst : at.earliest, at.hi, monthFirst < at.earliest) : spanOf(at.week, at.hi);
        unknown.push({ clear: { ocid, r, period, day: null }, span });
      }
      for (let asked = 0; asked < MAX_PROBES; asked++) {
        const day = probeDay(unknown.map((u) => u.span));
        if (!day) break;
        let past: SchedulerState;
        try {
          past = await pastDay(memberId, mine.account, mine.get, ocid, day);
        } catch {
          break;
        }
        for (const u of unknown) u.span = narrow(u.span, day, clearedIn(past, u.clear.r));
      }
      for (const u of unknown) {
        u.clear.day = dayOf(u.span);
        if (!settled(u.span)) whole = false;
      }
      return unknown.map((u) => u.clear);
    })
  );
  return { clears: clears.flat(), whole };
}

/** The rows of the clears whose day is known. A boss on the list twice (a monthly one seen at two times) is one row. */
function freshRows(clears: Clear[], owned: Owned, terms: (week: string) => MoneyTerms, wonPerEok: number): Row[] {
  const out = new Map<string, Row>();
  for (const c of clears) {
    const key = rowKey(c.period, c.ocid, c.r.boss);
    if (!c.day || out.has(key)) continue;
    out.set(key, { period: c.period, ocid: c.ocid, boss: c.r.boss, difficulty: c.r.diff, day: c.day, name: owned.get(c.ocid)?.name ?? "", ...amounts(c.ocid, c.r, terms(weekOf(c.day))), won_per_eok: wonPerEok });
  }
  return [...out.values()];
}

/** The kept rows whose money moved, among those of the weeks that still follow the settings (`follows`). */
function repriced(rows: Iterable<Row>, terms: (week: string) => MoneyTerms, wonPerEok: number, follows: (week: string) => boolean): Row[] {
  const out: Row[] = [];
  for (const kept of rows) {
    const week = weekOf(kept.day);
    if (!follows(week)) continue;
    const money = { ...amounts(kept.ocid, { boss: kept.boss, diff: kept.difficulty, key: bossKey(kept.boss, kept.difficulty) }, terms(week)), won_per_eok: wonPerEok };
    if (!sameMoney(kept, money)) out.push({ ...kept, ...money });
  }
  return out;
}

async function write(memberId: string, rows: Row[]): Promise<boolean> {
  if (!rows.length) return true;
  const now = new Date().toISOString();
  const done = await supabaseAdmin()
    .from("income_boss")
    .upsert(rows.map((r) => ({ user_id: memberId, ...r, updated_at: now })), { onConflict: "user_id,period,ocid,boss" });
  return !done.error;
}

/** The followed characters' schedulers as a past day ended (null = that one did not answer, or the day is not ready yet). */
async function pastStates(memberId: string, owned: Owned, followed: string[], day: string): Promise<Record<string, SchedulerState | null>> {
  const states: Record<string, SchedulerState | null> = {};
  await Promise.all(
    followed.map(async (ocid) => {
      const mine = owned.get(ocid);
      if (!mine) return;
      states[ocid] = await pastDay(memberId, mine.account, mine.get, ocid, day).catch(() => null);
    })
  );
  return states;
}

/** The periods a row of this week, last week or last month can be under. */
const periodsAt = (week: string, lastWeek: string, lastDay: string, month: string, prevMonth: string) => [week, lastWeek, month, prevMonth, week.slice(0, 7), lastWeek.slice(0, 7), lastDay.slice(0, 7)];

/**
 * Brings the member's boss records up to now. none = nothing to follow (no connected account, or no character
 * picked on the boss revenue page); changed = rows were written (the page reads the days again); the `-late` ones =
 * a boss cleared this week has no day yet (yesterday's data comes from NEXON in the small hours, or a call failed):
 * the next visit goes on.
 */
export async function syncBoss(memberId: string, now = Date.now()): Promise<BossSync> {
  const [found, picked, income] = await Promise.all([accountsOf(memberId), readSettings(memberId), readIncomeSettings(memberId)]);
  if (!found || picked === undefined || !income) return "failed";
  const followed = followedOf(picked, found.owned);
  if (!followed.length) return "none";

  const today = kstDate(now);
  const week = weekId(now);
  const lastDay = lastWeekDate(now);
  const lastWeek = weekOf(lastDay);
  const month = today.slice(0, 7);
  const monthEnd = addDays(`${month}-01`, -1);
  const prevMonth = monthEnd.slice(0, 7);
  // The oldest day NEXON surely still answers for (the 14th day back may be gone already).
  const earliest = addDays(today, -(LOOK_BACK_DAYS - 1));
  // What was cleared after the last visit and reset since: last week's bosses, and last month's monthly ones (a
  // monthly boss cleared on the month's last days shows in neither today's state nor last Wednesday's).
  const closingWeek = income.bossClosed < lastWeek;
  const closingMonth = income.bossMonth < prevMonth && monthEnd >= earliest;

  const rows = await rowsOf(memberId, periodsAt(week, lastWeek, lastDay, month, prevMonth));
  if (!rows) return "failed";

  const [live, lastW, lastM] = await Promise.all([
    statesOf(memberId, found.owned, followed).then((s) => newClears(memberId, found.owned, s.states, { hi: today, week, earliest }, rows)),
    closingWeek ? pastStates(memberId, found.owned, followed, lastDay).then((states) => newClears(memberId, found.owned, states, { hi: lastDay, week: lastWeek, earliest }, rows)) : null,
    closingMonth ? pastStates(memberId, found.owned, followed, monthEnd).then((states) => newClears(memberId, found.owned, states, { hi: monthEnd, week: weekOf(monthEnd), earliest, monthlyOnly: true }, rows)) : null,
  ]);

  // Read again after the calls above (they can take seconds): a drop checked meanwhile is counted.
  const [settings, values] = await Promise.all([readSettings(memberId), siteValues()]);
  if (!settings) return "failed";
  const terms = termsBy(settings, values);
  const wonPerEok = pricesNow(income, values).wonPerEok;
  // This week's kept rows follow the settings. Last week's do only while it is being closed and its checked drops
  // are still there (they go once this week's first change is saved); older ones never.
  const follows = (w: string) => w === week || (closingWeek && w === lastWeek && settings.got.week === lastWeek);
  const out = [...freshRows([...live.clears, ...(lastW?.clears ?? []), ...(lastM?.clears ?? [])], found.owned, terms, wonPerEok), ...repriced(rows.values(), terms, wonPerEok, follows)];
  if (!(await write(memberId, out))) return "failed";

  // Closed only when every connected account gave its characters: one that failed would lose its clears for good.
  const everyone = found.accounts.every((a) => !a.problem);
  const closed = { ...(everyone && lastW?.whole ? { boss_closed: lastWeek } : {}), ...(everyone && lastM?.whole ? { boss_month: prevMonth } : {}) };
  if (Object.keys(closed).length) {
    const kept = await supabaseAdmin().from("income_settings").upsert({ user_id: memberId, ...closed, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (kept.error) return "failed";
  }
  const state = out.length ? "changed" : "same";
  return live.whole ? state : `${state}-late`;
}

/**
 * This week's kept rows worked out again with the settings as they are now (a party size, a checked drop, a price
 * changed). NEXON is not asked: a boss cleared since the last `syncBoss` gets its row at the next one.
 */
export async function repriceBoss(memberId: string, now = Date.now()): Promise<boolean> {
  const week = weekId(now);
  const month = kstDate(now).slice(0, 7);
  // A week that began last month can hold a monthly boss of that month.
  const [settings, income, rows, values] = await Promise.all([readSettings(memberId), readIncomeSettings(memberId), rowsOf(memberId, [week, month, week.slice(0, 7)]), siteValues()]);
  if (!settings || !income || !rows) return false;
  return write(memberId, repriced(rows.values(), termsBy(settings, values), pricesNow(income, values).wonPerEok, (w) => w === week));
}
