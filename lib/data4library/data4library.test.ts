import { describe, expect, it, vi } from "vitest";
import { cleanAuthors, createData4LibraryClient, Data4LibraryError, splitTitle } from "./client";
import { isFiltered, loanFilterKey, loanFilterLabel, parseLoanFilter } from "./filters";
import { createLoanLoader, loanWindow, LOAN_TTL_MS, type CachedLoan, type LoanCache } from "./loader";
import type { LoanBook } from "./types";

// 실제 응답(2026-12) 모양
const sample = {
  response: {
    resultNum: 1,
    numFound: 5000,
    docs: [{
      doc: {
        no: 1, ranking: "1", bookname: "소년이 온다 :한강 장편소설 ", authors: "지은이: 한강", publisher: "창비",
        publication_year: "2014", isbn13: "9788936434120", class_nm: "문학 > 한국문학 > 소설", loan_count: "3100",
        bookImageURL: "http://image.aladin.co.kr/product/4086/97/cover/8936434128_2.jpg",
      },
    }],
  },
};
const ok = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;

describe("정보나루 클라이언트", () => {
  it("인기대출 응답을 화면용으로 바꾼다", async () => {
    const fetchImpl = ok(sample);
    const [book] = await createData4LibraryClient({ apiKey: "k", fetchImpl }).loanRanking("2026-11-10", "2026-12-09");
    expect(book).toMatchObject({
      rank: 1, isbn13: "9788936434120", title: "소년이 온다", subtitle: "한강 장편소설", author: "한강",
      publisher: "창비", publishYear: "2014", loanCount: 3100, category: "문학 > 한국문학 > 소설",
      coverUrl: "https://image.aladin.co.kr/product/4086/97/cover/8936434128_2.jpg",
    });
    const url = new URL(vi.mocked(fetchImpl).mock.calls[0][0] as string);
    expect(url.pathname).toBe("/api/loanItemSrch");
    expect(url.searchParams.get("startDt")).toBe("2026-11-10");
  });

  it("호출마다 사용량 기록을 부르고, 기록이 실패해도 조회는 계속한다", async () => {
    const onCall = vi.fn().mockRejectedValue(new Error("db"));
    await expect(createData4LibraryClient({ apiKey: "k", fetchImpl: ok(sample), onCall }).loanRanking("a", "b")).resolves.toHaveLength(1);
    expect(onCall).toHaveBeenCalledTimes(1);
  });

  it("오류 코드는 코드만 남기고, 키가 없으면 호출하지 않는다", async () => {
    const authErr = { response: { errCode: "authErr", error: "인증정보가 일치하지 않습니다." } };
    const error = await createData4LibraryClient({ apiKey: "k", fetchImpl: ok(authErr) }).loanRanking("a", "b").catch((e) => e);
    expect(error).toBeInstanceOf(Data4LibraryError);
    expect(error.detail).toBe("/loanItemSrch 200 AUTHERR");
    const fetchImpl = ok(sample);
    await expect(createData4LibraryClient({ apiKey: undefined, fetchImpl }).loanRanking("a", "b")).rejects.toBeInstanceOf(Data4LibraryError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("제목·저자 문자열을 정리한다", () => {
    expect(splitTitle("모순 :양귀자 장편소설")).toEqual({ title: "모순", subtitle: "양귀자 장편소설" });
    expect(splitTitle("제목만")).toEqual({ title: "제목만", subtitle: null });
    expect(cleanAuthors("지은이: 한강")).toBe("한강");
  });
});

describe("집계 기간", () => {
  it("서울 기준 어제까지 30일이다", () => {
    expect(loanWindow(new Date("2026-12-10T05:00:00Z"))).toEqual({ start: "2026-11-10", end: "2026-12-09" });
    // 서울 00:30(UTC 전날 15:30)이면 서울 날짜 기준으로 어제
    expect(loanWindow(new Date("2026-12-09T15:30:00Z")).end).toBe("2026-12-09");
  });
});

const book: LoanBook = { rank: 1, isbn13: "9788936434120", title: "t", subtitle: null, author: "", publisher: "", publishYear: null, coverUrl: null, loanCount: 1, category: null };

function memoryCache(initial: CachedLoan | null = null, key = "all") {
  const values = new Map<string, CachedLoan>(initial ? [[key, initial]] : []);
  const cache: LoanCache = { read: async (k) => values.get(k) ?? null, write: async (k, v) => { values.set(k, v); } };
  return { cache, get: (k = key) => values.get(k) ?? null };
}

describe("인기대출 로더", () => {
  const now = new Date("2026-12-10T05:00:00Z");

  it("캐시가 신선하면 부르지 않고, 만료되면 갱신해 저장한다", async () => {
    const fresh: CachedLoan = { payload: { basis: "x", books: [book] }, fetchedAt: now.toISOString(), expiresAt: new Date(now.getTime() + 1000).toISOString() };
    const fetchBooks = vi.fn(async () => [book, { ...book, rank: 2 }]);
    expect(await createLoanLoader({ cache: memoryCache(fresh).cache, now: () => now })("all", "전국", fetchBooks)).toMatchObject({ stale: false, books: [book] });
    expect(fetchBooks).not.toHaveBeenCalled();

    const empty = memoryCache();
    const result = await createLoanLoader({ cache: empty.cache, now: () => now })("all", "전국", fetchBooks);
    expect(result?.books).toHaveLength(2);
    expect(Date.parse(empty.get()!.expiresAt) - now.getTime()).toBe(LOAN_TTL_MS);
  });

  it("갱신에 실패하면 이전 순위를 stale로 보여 주고, 직후에는 다시 부르지 않는다", async () => {
    const old: CachedLoan = { payload: { basis: "이전", books: [book] }, fetchedAt: "2026-12-01T00:00:00Z", expiresAt: "2026-12-02T00:00:00Z" };
    const boom = vi.fn(async () => { throw new Error("down"); });
    const load = createLoanLoader({ cache: memoryCache(old).cache, now: () => now });
    expect(await load("all", "전국", boom)).toMatchObject({ stale: true, basis: "이전" });
    await load("all", "전국", boom);
    expect(boom).toHaveBeenCalledTimes(1);
  });

  it("빈 응답으로 이전 순위를 덮지 않는다", async () => {
    const old: CachedLoan = { payload: { basis: "이전", books: [book] }, fetchedAt: "2026-12-01T00:00:00Z", expiresAt: "2026-12-02T00:00:00Z" };
    const held = memoryCache(old);
    expect(await createLoanLoader({ cache: held.cache, now: () => now })("all", "전국", async () => [])).toMatchObject({ stale: true });
    expect(held.get()!.payload.basis).toBe("이전");
  });
});

describe("인기대출 조건", () => {
  it("목록에 없는 값은 조건 없음으로 본다", () => {
    expect(parseLoanFilter("11", "20")).toEqual({ region: "11", age: "20" });
    expect(parseLoanFilter("99", "x")).toEqual({ region: "", age: "" });
    expect(parseLoanFilter(["26"], undefined)).toEqual({ region: "26", age: "" });
    expect(isFiltered(parseLoanFilter("", ""))).toBe(false);
  });
  it("조건마다 캐시 키와 문구가 정해진다", () => {
    expect(loanFilterKey({ region: "", age: "" })).toBe("all");
    expect(loanFilterKey({ region: "11", age: "" })).toBe("r11");
    expect(loanFilterKey({ region: "11", age: "20" })).toBe("r11-a20");
    expect(loanFilterLabel({ region: "", age: "" })).toBe("전국");
    expect(loanFilterLabel({ region: "11", age: "20" })).toBe("서울 · 20대");
    expect(loanFilterLabel({ region: "", age: "8" })).toBe("전국 · 초등(8~13세)");
  });
  it("조건 조회는 지역·연령 값을 보내고 오래 기다린다", async () => {
    const fetchImpl = ok(sample);
    await createData4LibraryClient({ apiKey: "k", fetchImpl }).loanRanking("2026-11-10", "2026-12-09", { region: "11", age: "20" });
    const url = new URL(vi.mocked(fetchImpl).mock.calls[0][0] as string);
    expect(url.searchParams.get("region")).toBe("11");
    expect(url.searchParams.get("age")).toBe("20");
    const plain = ok(sample);
    await createData4LibraryClient({ apiKey: "k", fetchImpl: plain }).loanRanking("2026-11-10", "2026-12-09");
    expect(new URL(vi.mocked(plain).mock.calls[0][0] as string).searchParams.has("region")).toBe(false);
  });
  it("조건마다 따로 캐시한다", async () => {
    const held = memoryCache();
    const load = createLoanLoader({ cache: held.cache, now: () => new Date("2026-12-10T05:00:00Z") });
    const fetchBooks = vi.fn(async () => [book]);
    await load("all", "전국", fetchBooks);
    await load("r11-a20", "서울 · 20대", fetchBooks);
    expect(fetchBooks).toHaveBeenCalledTimes(2);
    expect(held.get("r11-a20")?.payload.basis).toContain("서울 · 20대");
    await load("r11-a20", "서울 · 20대", fetchBooks);
    expect(fetchBooks).toHaveBeenCalledTimes(2);
  });
  it("force면 캐시가 신선해도 새로 받고, 실패하면 이전 순위를 남긴다", async () => {
    const now = new Date("2026-12-10T05:00:00Z");
    const fresh: CachedLoan = { payload: { basis: "이전", books: [book] }, fetchedAt: now.toISOString(), expiresAt: new Date(now.getTime() + 3600_000).toISOString() };
    const held = memoryCache(fresh);
    const load = createLoanLoader({ cache: held.cache, now: () => now });
    const next = vi.fn(async () => [book, { ...book, rank: 2 }]);
    expect((await load("all", "전국", next, true))?.books).toHaveLength(2);
    expect(next).toHaveBeenCalledTimes(1);

    const boom = vi.fn(async () => { throw new Error("down"); });
    expect(await load("all", "전국", boom, true)).toMatchObject({ stale: true });
    expect(held.get()!.payload.books).toHaveLength(2);
  });
});
