// 인기대출 순위: ranking_cache(24시간)를 먼저 보고, 없거나 만료면 갱신한다. 갱신에 실패하면 이전 캐시.
import type { LoanBook, LoanRanking } from "./types";

export const LOAN_TTL_MS = 24 * 60 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 60_000;
/** 순위가 몇 일 치인지 */
export const LOAN_WINDOW_DAYS = 30;

export type CachedLoan = { payload: LoanRanking; fetchedAt: string; expiresAt: string };
/** key는 조건별 캐시 키(filters.ts의 loanFilterKey) */
export type LoanCache = {
  read(key: string): Promise<CachedLoan | null>;
  write(key: string, value: CachedLoan): Promise<void>;
};
export type LoanResult = LoanRanking & { fetchedAt: string; stale: boolean };

/** 서울 시간 기준 어제 (오늘 자료는 아직 모이는 중이다) */
export function seoulYesterday(now: Date) {
  return new Date(now.getTime() + (9 - 24) * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 어제까지 30일 */
export function loanWindow(now: Date) {
  const end = seoulYesterday(now);
  const start = new Date(Date.parse(`${end}T00:00:00Z`) - (LOAN_WINDOW_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
  return { start, end };
}

export const loanBasis = (start: string, end: string, label: string) => `${start} ~ ${end} ${label} 공공도서관 대출 건수`;

export function createLoanLoader({ cache, now = () => new Date() }: { cache: LoanCache; now?: () => Date }) {
  // 조건(key)마다 따로 센다
  const inFlight = new Map<string, Promise<LoanResult | null>>();
  const failedAt = new Map<string, number>();

  async function load(key: string, label: string, fetchBooks: (start: string, end: string) => Promise<LoanBook[]>, force: boolean): Promise<LoanResult | null> {
    const cached = await cache.read(key).catch((error) => {
      console.error("인기대출 캐시 읽기 실패", error);
      return null;
    });
    const at = now();
    if (!force && cached && Date.parse(cached.expiresAt) > at.getTime()) return { ...cached.payload, fetchedAt: cached.fetchedAt, stale: false };
    const previous = cached ? { ...cached.payload, fetchedAt: cached.fetchedAt, stale: true } : null;
    // 실패 직후에는 화면마다 다시 부르지 않는다
    if (!force && at.getTime() - (failedAt.get(key) ?? -Infinity) < RETRY_AFTER_FAILURE_MS) return previous;

    try {
      const { start, end } = loanWindow(at);
      const books = await fetchBooks(start, end);
      // 빈 응답으로 이전 순위를 덮지 않는다
      if (books.length === 0 && previous?.books.length) throw new Error("순위 응답이 비어 있습니다.");
      const payload = { basis: loanBasis(start, end, label), books };
      const fetchedAt = at.toISOString();
      await cache
        .write(key, { payload, fetchedAt, expiresAt: new Date(at.getTime() + LOAN_TTL_MS).toISOString() })
        .catch((error) => console.error("인기대출 캐시 저장 실패", error));
      failedAt.delete(key);
      return { ...payload, fetchedAt, stale: false };
    } catch (error) {
      console.error("인기대출 갱신 실패", error);
      failedAt.set(key, at.getTime());
      return previous;
    }
  }

  // 동시에 들어온 요청은 한 번만 갱신한다
  /** force: 캐시가 신선해도 새로 받는다(크론이 미리 데워 둘 때). 실패하면 이전 순위가 남는다. */
  return (key: string, label: string, fetchBooks: (start: string, end: string) => Promise<LoanBook[]>, force = false) => {
    let pending = inFlight.get(key);
    if (!pending) {
      pending = load(key, label, fetchBooks, force).finally(() => inFlight.delete(key));
      inFlight.set(key, pending);
    }
    return pending;
  };
}
