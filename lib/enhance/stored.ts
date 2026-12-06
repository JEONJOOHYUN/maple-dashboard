// Shapes of what 강화 기록 keeps in the browser (useStored's `valid`). A value that does not fit — edited by hand, left
// by an older build, cut short — falls back to the default instead of failing the page on every visit (the error
// screen covered the "모두 지우기" that would have cleared it).
// Types only from the calculator: the key screen loads this, and the star force tables wait for the board.
import type { MvpGrade } from "../ev/starforce.ts";
import { isRecord } from "../utils.ts";
import type { Discount } from "./judge.ts";
import type { ItemOverrides } from "./items.ts";
import type { SavedKey } from "./keys.ts";
import { WORLD_GROUPS, type WorldGroup } from "./worlds.ts";

/** One of these words. */
export const oneOf =
  <T extends string>(words: readonly T[]) =>
  (v: unknown): v is T =>
    typeof v === "string" && (words as readonly string[]).includes(v);

/** A list of these words. */
export const listOf = <T extends string>(words: readonly T[]) => {
  const word = oneOf(words);
  return (v: unknown): v is T[] => Array.isArray(v) && v.every(word);
};

export const isStringOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";

/** An object whose every value is text (typed fields kept as typed: the cube prices, the calculator's stat values). */
export const isTextRecord = (v: unknown): v is Record<string, string> => isRecord(v) && Object.values(v).every((x) => typeof x === "string");

/** A key in use: the key and its account id. */
export const isConnected = (v: unknown): v is { key: string; account: string } => isRecord(v) && typeof v.key === "string" && typeof v.account === "string";
export const isConnectedOrNull = (v: unknown): v is { key: string; account: string } | null => v === null || isConnected(v);

export const isSavedKeys = (v: unknown): v is SavedKey[] => Array.isArray(v) && v.every((k: unknown) => isRecord(k) && (k.name === undefined || typeof k.name === "string") && isConnected(k));

export const isDateRange = (v: unknown): v is { from: string; to: string } => isRecord(v) && typeof v.from === "string" && typeof v.to === "string";

export const isWorldGroups = listOf<WorldGroup>(WORLD_GROUPS);

/** Every grade, checked by the type: a grade added there must be added here. */
const MVP_GRADES: Record<MvpGrade, true> = { none: true, silver: true, gold: true, diamond: true };
const isMvp = oneOf(Object.keys(MVP_GRADES) as MvpGrade[]);
export const isDiscount = (v: unknown): v is Discount => isRecord(v) && isMvp(v.mvp) && typeof v.pcRoom === "boolean";

const isNumberRecord = (v: unknown): v is Record<string, number> => isRecord(v) && Object.values(v).every((x) => typeof x === "number" && Number.isFinite(x));

/** Levels and spare prices typed by the user: two item name → number tables. */
export const isItemOverrides = (v: unknown): v is ItemOverrides => isRecord(v) && isNumberRecord(v.levels) && isNumberRecord(v.spares);
