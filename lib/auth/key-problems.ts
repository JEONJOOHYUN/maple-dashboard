// What a member is told when a NEXON key kept with the account stopped working: the same words on every page that
// reads with those keys (숙제 현황, 보스 수익). Both are fixed on 내 정보, not on the page that noticed.
export const KEPT_KEY_PROBLEMS = {
  badKey: "API 키가 올바르지 않음 → 내 정보에서 키 교체",
  /** The kept key does not open (sealed with another secret, or the row was changed). */
  locked: "보관한 키를 열 수 없음 → 내 정보에서 다시 등록",
} as const;

// What a key check says when it fails, the same in the browser's key gate (강화 기록 · 보스 수익) and on 내 정보,
// where the server checks the key. Each place keeps its own quota line (the limits it names differ).
export const BAD_KEY = "API 키가 올바르지 않음";
export const NEXON_BUSY = "넥슨 API 점검 중 → 잠시 뒤 다시";
export const NEXON_UNREACHABLE = "넥슨 서버 연결 실패 → 잠시 뒤 다시";
export const NEXON_ODD = "넥슨 API 응답 오류 → 잠시 뒤 다시";
