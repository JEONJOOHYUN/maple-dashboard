// How the title of a missed line wraps, shared by the 개인 and 길드 tabs. It lives apart from the 개인 tab's component
// so the 길드 tab can use it without loading that whole module.

export const NBSP = " ";

/** A title like "24포인트 남음 (1번 프리셋)" or "여제의 축복 24 / 30": the bracket and the "a / b" each keep together. */
export const whatText = (what: string) =>
  what
    .replace(/\([^)]*\)/g, (m) => m.replaceAll(" ", NBSP))
    .replace(/(\d+) \/ (\d+)/g, `$1${NBSP}/${NBSP}$2`)
    .replace(/(\d\S*) (남음|미만|부위)/g, `$1${NBSP}$2`)
    // a last word of one or two letters ("넣을 자리 없음" → "없음") never sits alone
    .replace(/ (\S{1,2})$/, `${NBSP}$1`);
