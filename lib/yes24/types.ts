/** 화면에 쓰는 예스24 도서 정보. 예스24 판매가(salePrice)와 소개 글은 받지 않는다. */
export type Yes24Book = {
  goodsNo: string;
  isbn13: string | null;
  title: string;
  /** 부제목 */
  subtitle?: string | null;
  /** 리뷰 평점(0~10). 평점이 없으면 null */
  rating?: number | null;
  /** 책 소개·목차: 상세 조회에서만 채운다. 저장하지 않고 화면 표시용 캐시로만 쓴다(C-09). */
  introduction?: string | null;
  toc?: string | null;
  author: string;
  publisher: string;
  publishDate: string | null;
  /** 정가 */
  listPrice: number | null;
};

export type Yes24SearchResult = { books: Yes24Book[]; total: number };
export type Yes24Category = { id: string; name: string };
export type RankingKind = "realtime" | "daily" | "monthly" | "steady" | "new";

export const PAGE_SIZE = 20;

/** 검색 정렬 (예스24 itemList의 sort: DEFAULT·RELATION·RECENT·REG_DTS) */
export type SearchSort = "default" | "relevance" | "recent" | "registered";
export const SEARCH_SORTS: { value: SearchSort; label: string; param: string }[] = [
  { value: "default", label: "기본순", param: "DEFAULT" },
  { value: "relevance", label: "정확도순", param: "RELATION" },
  { value: "recent", label: "최신순", param: "RECENT" },
  { value: "registered", label: "등록일순", param: "REG_DTS" },
];
export const parseSort = (value: unknown): SearchSort => SEARCH_SORTS.find((s) => s.value === value)?.value ?? "default";

// 표지·상품 주소는 상품번호로 만든다. 그래서 DB에는 주소도 남기지 않는다.
export const yes24CoverUrl = (goodsNo: string) => `https://image.yes24.com/goods/${encodeURIComponent(goodsNo)}/L`;
export const yes24ProductUrl = (goodsNo: string) => `https://www.yes24.com/product/goods/${encodeURIComponent(goodsNo)}`;
