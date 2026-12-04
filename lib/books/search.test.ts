import { describe, expect, it, vi } from "vitest";
import type { Yes24Book } from "@/lib/yes24/types";
import { classifyQuery } from "./query";
import { detailForMember, searchForMember, type StoreBookRepo, type Yes24Source } from "./search";
import type { StoreBookRecord } from "./types";

const ISBN = "9791100000011";
const yes24Book: Yes24Book = {
  goodsNo: "111", isbn13: ISBN, title: "오후의 서점", author: "김하루", publisher: "마음출판사", publishDate: null, listPrice: 15000,
};
const record = (bookCode: string, over: Partial<StoreBookRecord> = {}): StoreBookRecord => ({
  id: bookCode, bookCode, variantLabel: null, price: 13500, onHand: 0, reserved: 0, available: 0, safetyStock: 0,
  tags: [], memo: null, isbn13: ISBN, goodsNo: null, title: "오후의 서점", author: "김하루", publisher: "마음출판사",
  listPrice: 15000, ...over,
});
const manual = record("OB-B000009", { isbn13: null, title: "오후의 손제본" });

const repo = (records: StoreBookRecord[]): StoreBookRepo => ({
  byIsbns: async (isbns) => records.filter((r) => r.isbn13 && isbns.includes(r.isbn13)),
  byCode: async (code) => records.filter((r) => r.bookCode === code),
  byKeyword: async (text) => records.filter((r) => r.title.includes(text)),
  waitingOrderCount: async () => 2,
  restockWatchCount: async () => 1,
});
const source = (): Yes24Source => ({
  search: vi.fn(async () => ({ books: [yes24Book], total: 1 })),
  detail: vi.fn(async () => yes24Book),
});
const down: Yes24Source = {
  search: async () => { throw new Error("timeout"); },
  detail: async () => { throw new Error("timeout"); },
};
const all = [record("OB-B000001"), record("OB-B000002", { variantLabel: "사인본", price: 18000 }), manual];
const keyword = classifyQuery("오후", "member");

describe("검색어 판별", () => {
  it("ISBN 10·13자리와 도서 코드", () => {
    expect(classifyQuery("979-11-0000001-1", "visitor")).toEqual({ kind: "isbn", isbn13: ISBN });
    expect(classifyQuery("8966260950", "visitor")).toEqual({ kind: "isbn", isbn13: "9788966260959" });
    expect(classifyQuery("ob-b000001", "member")).toEqual({ kind: "bookCode", code: "OB-B000001" });
    expect(classifyQuery("OB-B000001", "visitor").kind).toBe("keyword");
  });
});

describe("멤버 검색", () => {
  it("같은 ISBN 서점 도서를 모두 붙이고, 예스24에 없는 수기 도서도 보여 준다", async () => {
    const { books, total } = await searchForMember(source(), repo(all), keyword, 1, false);
    expect(total).toBe(2);
    expect(books.map((b) => [b.title, b.storeOnly, b.storeBooks.map((s) => s.bookCode)])).toEqual([
      ["오후의 손제본", true, ["OB-B000009"]],
      ["오후의 서점", false, ["OB-B000001", "OB-B000002"]],
    ]);
  });

  it("매장에 있는 책만·도서 코드는 예스24를 부르지 않는다", async () => {
    const yes24 = source();
    expect((await searchForMember(yes24, repo(all), keyword, 1, true)).total).toBe(2);
    const byCode = await searchForMember(yes24, repo(all), classifyQuery("OB-B000002", "member"), 1, false);
    expect(byCode.books[0].storeBooks.map((s) => s.bookCode)).toEqual(["OB-B000002"]);
    expect(yes24.search).not.toHaveBeenCalled();
    expect(yes24.detail).not.toHaveBeenCalled();
  });

  it("예스24가 실패하면 서점 도서만 돌려주고 오류를 알린다", async () => {
    const result = await searchForMember(down, repo(all), keyword, 1, false);
    expect(result.externalError).toBe(true);
    expect(result.books).toHaveLength(2);
  });

  it("상세: 예스24가 실패해도 서점 도서와 대기 건수를 보여 준다", async () => {
    const result = await detailForMember(down, repo(all), ISBN);
    expect(result).toMatchObject({ externalError: true, waitingOrders: 2, restockWatches: 1 });
    expect(result.book?.storeBooks).toHaveLength(2);
  });
});
