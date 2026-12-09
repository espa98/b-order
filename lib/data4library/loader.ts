// 인기대출 순위: ranking_cache(24시간)를 먼저 보고, 없거나 만료면 갱신한다. 갱신에 실패하면 이전 캐시.
import { CACHE_TTL_MS, createCachedLoader, type Cached, type CacheStore, type Loaded } from "./cached-loader";
import type { LoanBook, LoanRanking } from "./types";

export const LOAN_TTL_MS = CACHE_TTL_MS;
/** 순위가 몇 일 치인지 */
export const LOAN_WINDOW_DAYS = 30;

export type CachedLoan = Cached<LoanRanking>;
/** key는 조건별 캐시 키(filters.ts의 loanFilterKey) */
export type LoanCache = CacheStore<LoanRanking>;
export type LoanResult = Loaded<LoanRanking>;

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

export function createLoanLoader({ cache, now }: { cache: LoanCache; now?: () => Date }) {
  const load = createCachedLoader<LoanRanking>({ cache, now, isEmpty: (v) => v.books.length === 0, label: "인기대출" });
  return (key: string, label: string, fetchBooks: (start: string, end: string) => Promise<LoanBook[]>, force = false) =>
    load(
      key,
      async (at) => {
        const { start, end } = loanWindow(at);
        return { basis: loanBasis(start, end, label), books: await fetchBooks(start, end) };
      },
      force,
    );
}
