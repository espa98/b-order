// F-AUTH-01: 5회 연속 실패 시 5분 대기 안내.
// 브라우저 쿠키로 세는 "안내"다. 쿠키를 지우면 초기화되므로 무차별 대입 방어는
// Supabase Auth의 요청 제한(rate limit)이 맡는다.
export const MAX_FAILURES = 5;
export const LOCK_MS = 5 * 60 * 1000;
export const LOCK_COOKIE = "bo_login_fail";

export type LoginFailures = { count: number; lockedUntil: number };

export function parseFailures(raw: string | undefined): LoginFailures {
  const [count, lockedUntil] = (raw ?? "").split(".").map(Number);
  return { count: count || 0, lockedUntil: lockedUntil || 0 };
}

export const serializeFailures = (f: LoginFailures) => `${f.count}.${f.lockedUntil}`;

export function remainingLockSeconds(f: LoginFailures, now: number) {
  return Math.max(0, Math.ceil((f.lockedUntil - now) / 1000));
}

export function addFailure(f: LoginFailures, now: number): LoginFailures {
  // 대기가 끝난 뒤의 실패는 처음부터 다시 센다
  const base = f.lockedUntil && f.lockedUntil <= now ? 0 : f.count;
  const count = base + 1;
  return { count, lockedUntil: count >= MAX_FAILURES ? now + LOCK_MS : 0 };
}

export function lockMessage(seconds: number) {
  const minutes = Math.ceil(seconds / 60);
  return `로그인을 5번 실패했어요. ${minutes}분 후에 다시 시도해 주세요.`;
}
