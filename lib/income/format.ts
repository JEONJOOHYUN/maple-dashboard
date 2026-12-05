// How 내 수익 writes meso in 억 where there is little room. Kept in lib/ rather than with the page's other
// formatters (components/income/format.ts): the home page's server action writes this week's numbers the same way,
// and server code must not reach into components/.
import { formatNumber } from "../format.ts";
import { EOK } from "./calc.ts";

/** Meso in a narrow place: "3.19억" from 1억 up, "5,500만" under it. */
export const mesoShort = (meso: number): string => (meso >= EOK ? `${Math.round(meso / (EOK / 100)) / 100}억` : meso >= 10_000 ? `${formatNumber(meso / 10_000)}만` : formatNumber(meso));

const eokOf = (meso: number, digits: number): string => `${(Math.round(meso / (EOK / 10 ** digits)) / 10 ** digits).toLocaleString("ko-KR")}억`;
/**
 * A calendar cell's number: always 억 ("324.12억", "0.55억"), whichever unit the page is in. A cell has no room to
 * say its unit, and 억 is how the game's money is read. Under 100만 there is no 억 to write: "50만".
 * Not `eok` of components/ev/ui.tsx, which writes the calculators' meso differently.
 */
export const eokCell = (meso: number): string => (meso >= 1_000_000 ? eokOf(meso, 2) : mesoShort(meso));
/** Beside a picture in a calendar cell: one decimal from 100억, none from 1,000억 ("278.6억"), so it stays inside. */
export const eokLine = (meso: number): string => (meso >= 1_000_000 ? eokOf(meso, meso >= 1000 * EOK ? 0 : meso >= 100 * EOK ? 1 : 2) : mesoShort(meso));
/** The same in a phone's cell (about 28px of room, four characters): "324억" from 10억 up, "3.2억" under it. */
export const eokTiny = (meso: number): string => (meso >= 1_000_000 ? eokOf(meso, meso >= 10 * EOK ? 0 : 1) : mesoShort(meso));
