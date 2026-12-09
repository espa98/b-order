// 검색·상세 조립. 방문자 함수는 서점 도서 저장소를 아예 받지 않는다.
import { PAGE_SIZE, type SearchSort, type Yes24Book, type Yes24SearchResult } from "@/lib/yes24/types";
import type { SearchQuery } from "./query";
import type { MemberBook, StoreBookRecord, VisitorBook } from "./types";
import { fromStoreBooks, toVisitorBook, withStoreBooks } from "./view";

export type Yes24Source = {
  search(query: string, page: number, sort?: SearchSort): Promise<Yes24SearchResult>;
  detail(isbn13: string): Promise<Yes24Book | null>;
};

/** 로그인한 멤버의 권한(RLS)으로 읽는 서점 도서 */
export type StoreBookRepo = {
  byIsbns(isbns: string[]): Promise<StoreBookRecord[]>;
  byCode(code: string): Promise<StoreBookRecord[]>;
  /** 제목·저자·출판사 부분 일치 */
  byKeyword(text: string): Promise<StoreBookRecord[]>;
  waitingOrderCount(bookIds: string[]): Promise<number>;
  restockWatchCount(bookIds: string[]): Promise<number>;
};

type Page<T> = { books: T[]; total: number; externalError: boolean };

/** 실패하면 null */
async function fetchYes24(source: Yes24Source, query: SearchQuery, page: number, sort: SearchSort): Promise<Yes24SearchResult | null> {
  try {
    if (query.kind === "keyword") return await source.search(query.text, page, sort);
    const book = query.kind === "isbn" && page === 1 ? await source.detail(query.isbn13) : null;
    return { books: book ? [book] : [], total: book ? 1 : 0 };
  } catch (error) {
    console.error("예스24 검색 실패", error);
    return null;
  }
}

export async function searchForVisitor(source: Yes24Source, query: SearchQuery, page: number, sort: SearchSort = "default"): Promise<Page<VisitorBook>> {
  const result = await fetchYes24(source, query, page, sort);
  return { books: result?.books.map(toVisitorBook) ?? [], total: result?.total ?? 0, externalError: !result };
}

const isbnsOf = (books: { isbn13: string | null }[]) => [...new Set(books.flatMap((b) => b.isbn13 ?? []))];

/** 검색어에 맞는 서점 도서. 같은 ISBN의 다른 구분도 함께 가져온다. */
async function matchStoreBooks(repo: StoreBookRepo, query: SearchQuery) {
  if (query.kind === "isbn") return repo.byIsbns([query.isbn13]);
  if (query.kind === "bookCode") return repo.byCode(query.code);
  const matched = await repo.byKeyword(query.text);
  const isbns = isbnsOf(matched);
  const siblings = isbns.length ? await repo.byIsbns(isbns) : [];
  return [...new Map([...matched, ...siblings].map((r) => [r.id, r])).values()];
}

export async function searchForMember(
  source: Yes24Source,
  repo: StoreBookRepo,
  query: SearchQuery,
  page: number,
  storeOnly: boolean,
  sort: SearchSort = "default",
): Promise<Page<MemberBook>> {
  const matched = await matchStoreBooks(repo, query);
  const fromStore = (externalError: boolean): Page<MemberBook> => {
    const books = fromStoreBooks(matched);
    return { books: books.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: books.length, externalError };
  };

  // "매장에 있는 책만"과 도서 코드 검색은 예스24를 부르지 않는다
  if (storeOnly || query.kind === "bookCode") {
    const result = fromStore(false);
    return { ...result, books: result.books.map((b) => ({ ...b, storeOnly: false })) };
  }

  const external = await fetchYes24(source, query, page, sort);
  if (!external) return fromStore(true);

  const isbns = isbnsOf(external.books);
  const records = isbns.length ? await repo.byIsbns(isbns) : [];
  const shown = new Set(isbns);
  // 이번 예스24 결과에 없는 서점 도서(수기 등록 등)는 첫 페이지 앞에 붙인다
  const extra = fromStoreBooks(matched.filter((r) => !r.isbn13 || !shown.has(r.isbn13)));
  return {
    books: [...(page === 1 ? extra : []), ...withStoreBooks(external.books, records)],
    total: external.total + extra.length,
    externalError: false,
  };
}

async function fetchDetail(source: Yes24Source, isbn13: string) {
  try {
    return { book: await source.detail(isbn13), externalError: false };
  } catch (error) {
    console.error("예스24 상세 조회 실패", error);
    return { book: null, externalError: true };
  }
}

export async function detailForVisitor(
  source: Yes24Source,
  isbn13: string,
): Promise<{ book: VisitorBook | null; externalError: boolean }> {
  const { book, externalError } = await fetchDetail(source, isbn13);
  return { book: book && toVisitorBook(book), externalError };
}

export async function detailForMember(source: Yes24Source, repo: StoreBookRepo, isbn13: string) {
  const [{ book, externalError }, records] = await Promise.all([fetchDetail(source, isbn13), repo.byIsbns([isbn13])]);
  const ids = records.map((r) => r.id);
  const [waitingOrders, restockWatches] = ids.length
    ? await Promise.all([repo.waitingOrderCount(ids), repo.restockWatchCount(ids)])
    : [0, 0];
  // 요청한 ISBN의 서점 도서를 붙인다
  const memberBook: MemberBook | null = book
    ? withStoreBooks([{ ...book, isbn13 }], records)[0]
    : (fromStoreBooks(records)[0] ?? null);
  return { book: memberBook, waitingOrders, restockWatches, externalError };
}
