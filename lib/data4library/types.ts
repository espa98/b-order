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

export const DATA4LIBRARY_URL = "https://www.data4library.kr";
