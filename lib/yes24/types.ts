/** 화면에 쓰는 예스24 도서 정보. 예스24 판매가(salePrice)와 소개 글은 받지 않는다. */
export type Yes24Book = {
  goodsNo: string;
  isbn13: string | null;
  title: string;
  author: string;
  publisher: string;
  publishDate: string | null;
  /** 정가 */
  listPrice: number | null;
};

export type Yes24SearchResult = { books: Yes24Book[]; total: number };
export type Yes24Category = { id: string; name: string };
export type RankingKind = "daily" | "monthly" | "steady" | "new";

export const PAGE_SIZE = 20;

// 표지·상품 주소는 상품번호로 만든다. 그래서 DB에는 주소도 남기지 않는다.
export const yes24CoverUrl = (goodsNo: string) => `https://image.yes24.com/goods/${encodeURIComponent(goodsNo)}/L`;
export const yes24ProductUrl = (goodsNo: string) => `https://www.yes24.com/product/goods/${encodeURIComponent(goodsNo)}`;
export const YES24_WEEKLY_URL = "https://www.yes24.com/product/category/weekbestseller?categoryNumber=001";
