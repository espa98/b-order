// 인기대출 순위: ranking_cache(24시간)를 먼저 보고, 없거나 만료면 갱신한다. 갱신에 실패하면 이전 캐시.
import type { LoanBook, LoanRanking } from "./types";

export const LOAN_TTL_MS = 24 * 60 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 60_000;
/** 순위가 몇 일 치인지 */
export const LOAN_WINDOW_DAYS = 30;

export type CachedLoan = { payload: LoanRanking; fetchedAt: string; expiresAt: string };
export type LoanCache = {
  read(): Promise<CachedLoan | null>;
  write(value: CachedLoan): Promise<void>;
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

export const loanBasis = (start: string, end: string) => `${start} ~ ${end} 전국 공공도서관 대출 건수`;

export function createLoanLoader({ cache, now = () => new Date() }: { cache: LoanCache; now?: () => Date }) {
  let inFlight: Promise<LoanResult | null> | undefined;
  let failedAt = -Infinity;

  async function load(fetchBooks: (start: string, end: string) => Promise<LoanBook[]>): Promise<LoanResult | null> {
    const cached = await cache.read().catch((error) => {
      console.error("인기대출 캐시 읽기 실패", error);
      return null;
    });
    const at = now();
    if (cached && Date.parse(cached.expiresAt) > at.getTime()) return { ...cached.payload, fetchedAt: cached.fetchedAt, stale: false };
    const previous = cached ? { ...cached.payload, fetchedAt: cached.fetchedAt, stale: true } : null;
    // 실패 직후에는 화면마다 다시 부르지 않는다
    if (at.getTime() - failedAt < RETRY_AFTER_FAILURE_MS) return previous;

    try {
      const { start, end } = loanWindow(at);
      const books = await fetchBooks(start, end);
      // 빈 응답으로 이전 순위를 덮지 않는다
      if (books.length === 0 && previous?.books.length) throw new Error("순위 응답이 비어 있습니다.");
      const payload = { basis: loanBasis(start, end), books };
      const fetchedAt = at.toISOString();
      await cache
        .write({ payload, fetchedAt, expiresAt: new Date(at.getTime() + LOAN_TTL_MS).toISOString() })
        .catch((error) => console.error("인기대출 캐시 저장 실패", error));
      failedAt = -Infinity;
      return { ...payload, fetchedAt, stale: false };
    } catch (error) {
      console.error("인기대출 갱신 실패", error);
      failedAt = at.getTime();
      return previous;
    }
  }

  // 동시에 들어온 요청은 한 번만 갱신한다
  return (fetchBooks: (start: string, end: string) => Promise<LoanBook[]>) => {
    inFlight ??= load(fetchBooks).finally(() => { inFlight = undefined; });
    return inFlight;
  };
}
