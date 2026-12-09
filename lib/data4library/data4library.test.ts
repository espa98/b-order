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

// 실제 응답(2026-12, 일부) 모양
const analysis = {
  response: {
    book: { bookname: "소년이 온다 :한강 장편소설", loanCnt: 271063 },
    loanHistory: [
      { loan: { month: "2026년 10월", loanCnt: 3411, ranking: 2 } },
      { loan: { month: "2026년 11월", loanCnt: 3102, ranking: 1 } },
    ],
    loanGrps: [
      { loanGrp: { age: "40대", gender: "여성", loanCnt: 648 } },
      { loanGrp: { age: "40대", gender: "남성", loanCnt: 191 } },
      { loanGrp: { age: "60대이상", gender: "여성", loanCnt: 136 } },
      { loanGrp: { age: "", gender: "여성", loanCnt: 132 } },
    ],
    coLoanBooks: [
      { book: { bookname: "작별하지 않는다 :한강 장편소설 ", authors: "지은이: 한강", publisher: "문학동네", publication_year: "2021", isbn13: "9788954682152" } },
      { book: { bookname: "ISBN 없는 책", authors: "x", publisher: "y", publication_year: "2020", isbn13: "" } },
    ],
  },
};

describe("도서별 대출 정보", () => {
  it("누적·월별·연령·성별·함께 대출된 도서로 정리한다", async () => {
    const fetchImpl = ok(analysis);
    const info = await createData4LibraryClient({ apiKey: "k", fetchImpl }).bookLoanInfo("9788936434120");
    expect(new URL(vi.mocked(fetchImpl).mock.calls[0][0] as string).pathname).toBe("/api/usageAnalysisList");
    expect(info).toMatchObject({
      totalLoans: 271063,
      months: [{ label: "2026.10", count: 3411, rank: 2 }, { label: "2026.11", count: 3102, rank: 1 }],
      ages: [{ label: "40대", count: 839 }, { label: "60대 이상", count: 136 }, { label: "연령 미상", count: 132 }],
      genders: [{ label: "여성", count: 916 }, { label: "남성", count: 191 }],
      coLoaned: [{ isbn13: "9788954682152", title: "작별하지 않는다", author: "한강" }],
    });
    expect(info?.coLoaned).toHaveLength(1);
  });

  it("대출 기록이 없으면 null이다", async () => {
    const empty = { response: { book: { loanCnt: 0 }, loanHistory: [], loanGrps: [], coLoanBooks: [] } };
    expect(await createData4LibraryClient({ apiKey: "k", fetchImpl: ok(empty) }).bookLoanInfo("9780000000002")).toBeNull();
  });
});

describe("소장 도서관", () => {
  const libs = {
    response: {
      numFound: 321,
      libs: [
        { lib: { libCode: "711618", libName: "나무 작은도서관", address: "서울특별시 노원구 동일로 1405", tel: "070-4158-9660", fax: "-", homepage: "https://www.nowonlib.kr/", closed: "매주 토요일, 일요일", operatingTime: "평일 09:00 ~ 18:00" } },
        { lib: { libCode: "111456", libName: "가락몰도서관", address: "서울특별시 송파구", tel: "-", homepage: "javascript:alert(1)", closed: "-", operatingTime: "" } },
      ],
    },
  };

  it("지역·쪽을 보내고 도서관 정보를 정리한다", async () => {
    const fetchImpl = ok(libs);
    const page = await createData4LibraryClient({ apiKey: "k", fetchImpl }).librariesByBook("9788936434120", "11", 2, 10);
    const url = new URL(vi.mocked(fetchImpl).mock.calls[0][0] as string);
    expect(url.pathname).toBe("/api/libSrchByBook");
    expect(Object.fromEntries(["isbn", "region", "pageNo", "pageSize"].map((k) => [k, url.searchParams.get(k)]))).toEqual({ isbn: "9788936434120", region: "11", pageNo: "2", pageSize: "10" });
    expect(page.total).toBe(321);
    expect(page.libraries[0]).toEqual({
      code: "711618", name: "나무 작은도서관", address: "서울특별시 노원구 동일로 1405", tel: "070-4158-9660",
      homepage: "https://www.nowonlib.kr/", closed: "매주 토요일, 일요일", operatingTime: "평일 09:00 ~ 18:00",
    });
  });

  it("값이 없는 칸은 null로 두고, http(s)가 아닌 홈페이지는 버린다", async () => {
    const page = await createData4LibraryClient({ apiKey: "k", fetchImpl: ok(libs) }).librariesByBook("9788936434120", "11", 1, 10);
    expect(page.libraries[1]).toMatchObject({ tel: null, homepage: null, closed: null, operatingTime: null });
  });

  it("대출 가능 여부를 읽는다", async () => {
    const fetchImpl = ok({ response: { result: { hasBook: "Y", loanAvailable: "N" } } });
    expect(await createData4LibraryClient({ apiKey: "k", fetchImpl }).loanAvailability("711618", "9788936434120")).toEqual({ hasBook: true, loanAvailable: false });
    expect(new URL(vi.mocked(fetchImpl).mock.calls[0][0] as string).searchParams.get("libCode")).toBe("711618");
  });
});
