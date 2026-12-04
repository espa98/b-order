// 방문자 응답 JSON에 판매가·재고 키가 없어야 한다 (BR-05, 규칙 4)
import { describe, expect, it, vi } from "vitest";
import { createYes24Client } from "@/lib/yes24/client";
import { classifyQuery } from "./query";
import { detailForVisitor, searchForMember, searchForVisitor, type StoreBookRepo } from "./search";
import type { StoreBookRecord } from "./types";

const ISBN = "9791100000011";

// 예스24 원본에는 판매가(salePrice)가 있다. 서점 값처럼 보이는 필드도 섞어 새는지 본다.
const rawItem = {
  itemId: 111, title: "오후의 서점", author: "김하루", publisher: "마음출판사", isbn13: ISBN,
  publishDate: "2026-01-02", shopPrice: 15000, salePrice: 12345, price: 1, on_hand: 2, reserved: 3,
};

const source = createYes24Client({
  apiKey: "k",
  fetchImpl: async () => Response.json({ success: true, data: { items: [rawItem], totalCount: 1 } }),
});

const FORBIDDEN = /price|on_?hand|reserved|available|safety|memo|storeBooks|bookCode/i;

function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) => [key, ...keysOf(child)]);
}

const forbiddenKeys = (response: unknown) =>
  keysOf(JSON.parse(JSON.stringify(response))).filter((key) => key !== "listPrice" && FORBIDDEN.test(key));

describe("방문자 응답", () => {
  it.each([
    ["키워드 검색", () => searchForVisitor(source, classifyQuery("서점", "visitor"), 1)],
    ["ISBN 검색", () => searchForVisitor(source, classifyQuery(ISBN, "visitor"), 1)],
    ["상세", () => detailForVisitor(source, ISBN)],
  ])("%s에 price·on_hand·reserved 키가 없다", async (_name, run) => {
    const response = await run();
    const json = JSON.stringify(response);
    expect(json).toContain("오후의 서점");
    expect(forbiddenKeys(response)).toEqual([]);
    expect(json).not.toContain("12345");
  });

  it("검사기는 멤버 응답의 판매가·재고를 잡아낸다", async () => {
    const record: StoreBookRecord = {
      id: "1", bookCode: "OB-B000001", variantLabel: null, price: 13500, onHand: 1, reserved: 0, available: 1,
      safetyStock: 0, tags: [], memo: null, isbn13: ISBN, goodsNo: null, title: "오후의 서점", author: null,
      publisher: null, listPrice: 15000,
    };
    const repo: StoreBookRepo = {
      byIsbns: vi.fn(async () => [record]), byCode: vi.fn(async () => []), byKeyword: vi.fn(async () => []),
      waitingOrderCount: vi.fn(async () => 0), restockWatchCount: vi.fn(async () => 0),
    };
    const response = await searchForMember(source, repo, classifyQuery("서점", "member"), 1, false);
    expect(forbiddenKeys(response)).toEqual(expect.arrayContaining(["price", "onHand", "reserved"]));
  });
});
