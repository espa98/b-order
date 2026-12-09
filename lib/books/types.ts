/**
 * 방문자 데이터와 멤버 데이터의 타입을 나눈다 (BR-05).
 * VisitorBook에는 판매가·재고 필드가 아예 없다. 방문자 응답은 이 타입만 만든다.
 */
export type VisitorBook = {
  key: string;
  isbn13: string | null;
  title: string;
  subtitle?: string | null;
  rating?: number | null;
  introduction?: string | null;
  toc?: string | null;
  author: string;
  publisher: string;
  publishDate: string | null;
  /** 정가 */
  listPrice: number | null;
  coverUrl: string | null;
  yes24Url: string | null;
};

export type StoreBook = {
  id: string;
  bookCode: string;
  variantLabel: string | null;
  price: number;
  onHand: number;
  reserved: number;
  available: number;
  safetyStock: number;
  tags: string[];
  memo: string | null;
};

/** 서점 도서 한 건과 그 서지 정보 (예스24에 없는 도서를 그리는 데 쓴다) */
export type StoreBookRecord = StoreBook & {
  isbn13: string | null;
  goodsNo: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  listPrice: number | null;
};

export type MemberBook = VisitorBook & {
  storeBooks: StoreBook[];
  /** 예스24 결과 없이 서점 도서만으로 만든 항목 */
  storeOnly: boolean;
};
