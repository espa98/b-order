/** 도서관 정보나루 인기대출 도서 한 권 (화면용). 서점 판매가·재고와 무관한 공개 정보다. */
export type LoanBook = {
  rank: number;
  isbn13: string | null;
  title: string;
  subtitle: string | null;
  author: string;
  publisher: string;
  publishYear: string | null;
  coverUrl: string | null;
  /** 집계 기간 안 대출 건수 */
  loanCount: number;
  /** 분류(예: 문학 > 한국문학 > 소설) */
  category: string | null;
};

export type LoanRanking = {
  /** 집계 기간 설명 */
  basis: string;
  books: LoanBook[];
};

/** 한 권의 도서관 대출 정보(도서별 이용분석). 방문자·멤버 공통, 서점 데이터와 무관하다. */
export type BookLoanInfo = {
  /** 누적 대출 건수 */
  totalLoans: number;
  /** 최근 12개월, 오래된 달부터 */
  months: { label: string; count: number; rank: number | null }[];
  /** 연령대별 대출 건수(남녀 합산), 많은 순 */
  ages: { label: string; count: number }[];
  genders: { label: string; count: number }[];
  /** 함께 대출된 도서 */
  coLoaned: { isbn13: string; title: string; author: string; publisher: string; publishYear: string | null }[];
};

/** 책을 소장한 도서관 한 곳 */
export type Library = {
  code: string;
  name: string;
  address: string;
  tel: string | null;
  homepage: string | null;
  /** 휴관일 */
  closed: string | null;
  operatingTime: string | null;
};
export type LibraryPage = { total: number; libraries: Library[] };
/** 도서관 한 곳의 소장·대출 가능 여부 */
export type LoanAvailability = { hasBook: boolean; loanAvailable: boolean };

export const LIBRARY_PAGE_SIZE = 10;

export const DATA4LIBRARY_URL = "https://www.data4library.kr";
