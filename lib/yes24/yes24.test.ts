import { describe, expect, it, vi } from "vitest";
import { createYes24Client, Yes24Error } from "./client";
import { createMemo } from "./memo";
import { createRankingLoader, RANKING_TTL_MS, seoulYesterday, type CachedRanking, type RankingCache } from "./ranking";
import { createRateLimiter } from "./rate-limit";
import type { Yes24Book } from "./types";

const E_EXT = "도서 정보를 불러오지 못했어요. 매장에 등록된 도서로 검색하거나 직접 입력해 주세요.";
const ok = (data: unknown) => Response.json({ success: true, data });
const fail = (status: number, errorCode: string) => Response.json({ success: false, errorCode, data: null }, { status });

describe("예스24 클라이언트", () => {
  it("키는 헤더로 보내고, 호출마다 한 번 센다", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => ok({ items: [], totalCount: 0 }));
    const onCall = vi.fn(async () => {});
    const client = createYes24Client({ apiKey: "secret", fetchImpl, onCall });
    await client.search("과학", 2);
    await client.ranking("daily", "001", "2026-12-03");

    expect(onCall).toHaveBeenCalledTimes(2);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toMatch(/^https:\/\/apis\.yes24\.com\/v1\/goods\/itemList\?/);
    expect(String(url)).toContain("page=2");
    expect(String(url)).not.toContain("secret");
    expect(init?.headers).toEqual({ "X-Api-Key": "secret" });
    expect(String(fetchImpl.mock.calls[1][0])).toContain("/category/bestsellerDaily?");
    expect(String(fetchImpl.mock.calls[1][0])).toContain("date=2026-12-03");
  });

  // 모양은 실제 응답을 따른다
  it("출간일 yyyyMMdd를 바꾸고, 분야는 국내도서 바로 아래만 남긴다", async () => {
    const category = (categoryId: string, categoryFullPath: string) => ({ categoryId, categoryName: categoryFullPath, categoryFullPath });
    const client = createYes24Client({
      apiKey: "k",
      fetchImpl: async (url) =>
        String(url).includes("/category/list")
          ? ok({
              data: [
                category("001", "국내도서"),
                category("001001001", "국내도서>가정 살림"),
                category("001001001001", "국내도서>가정 살림>요리"),
                category("002001001", "외국도서>소설"),
              ],
            })
          : ok({ items: [{ itemId: 1, title: "t", publishDate: "20211004", shopPrice: 8000, salePrice: 7200 }] }),
    });
    expect((await client.categories()).map((c) => c.id)).toEqual(["001001001"]);
    expect(await client.detail("9791100000011")).toMatchObject({ publishDate: "2021-10-04", listPrice: 8000 });
  });

  it("결과 없음 코드는 오류가 아니다", async () => {
    const client = createYes24Client({ apiKey: "k", fetchImpl: async () => fail(404, "SEARCH_001") });
    expect(await client.search("없는책")).toEqual({ books: [], total: 0 });
  });

  it.each([
    ["한도 초과", async () => fail(429, "RATE_002")],
    ["HTML 503", async () => new Response("<html>", { status: 503 })],
    ["네트워크 오류", async () => { throw new TypeError("fetch failed"); }],
  ])("%s는 E-EXT", async (_name, fetchImpl) => {
    const client = createYes24Client({ apiKey: "k", fetchImpl: fetchImpl as typeof fetch });
    await expect(client.detail("9791100000011")).rejects.toThrow(E_EXT);
  });

  it("시간 초과는 E-EXT, 사용량 기록 실패는 조회를 막지 않는다", async () => {
    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason)));
    await expect(createYes24Client({ apiKey: "k", fetchImpl: hang, timeoutMs: 10 }).search("a")).rejects.toThrow(Yes24Error);

    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const client = createYes24Client({
      apiKey: "k",
      fetchImpl: async () => ok({ items: [] }),
      onCall: async () => { throw new Error("db down"); },
    });
    await expect(client.search("a")).resolves.toEqual({ books: [], total: 0 });
    log.mockRestore();
  });

  it("키가 없으면 호출하지 않는다", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(createYes24Client({ apiKey: undefined, fetchImpl }).search("a")).rejects.toThrow(E_EXT);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

const book: Yes24Book = { goodsNo: "1", isbn13: null, title: "t", author: "a", publisher: "p", publishDate: null, listPrice: 1000 };

function memoryCache(initial: CachedRanking | null = null) {
  const state = { value: initial };
  const cache: RankingCache = { read: async () => state.value, write: async (_key, value) => void (state.value = value) };
  return { state, cache };
}

describe("순위 캐시", () => {
  const start = new Date("2026-12-04T00:00:00Z");

  it("6시간 안에는 다시 부르지 않고, 만료되면 갱신한다", async () => {
    let at = start;
    const load = createRankingLoader({ cache: memoryCache().cache, now: () => at });
    const fetchBooks = vi.fn(async () => [book]);

    const [first] = await Promise.all([load("daily", "all", fetchBooks), load("daily", "all", fetchBooks)]);
    expect(first).toMatchObject({ stale: false, basis: "2026년 12월 3일 일별 판매" });
    await load("daily", "all", fetchBooks);
    expect(fetchBooks).toHaveBeenCalledTimes(1);

    at = new Date(start.getTime() + RANKING_TTL_MS + 1);
    await load("daily", "all", fetchBooks);
    expect(fetchBooks).toHaveBeenCalledTimes(2);
  });

  it("갱신에 실패하면 이전 캐시와 갱신 시각, 캐시도 없으면 null", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const old: CachedRanking = {
      payload: { basis: "이전", books: [book] }, fetchedAt: "2026-12-03T00:00:00.000Z", expiresAt: "2026-12-03T06:00:00.000Z",
    };
    const boom = vi.fn(async () => { throw new Error("down"); });
    const load = createRankingLoader({ cache: memoryCache(old).cache, now: () => start });
    expect(await load("daily", "all", boom)).toMatchObject({ stale: true, fetchedAt: old.fetchedAt, basis: "이전" });
    // 실패 직후에는 다시 부르지 않는다
    await load("daily", "all", boom);
    expect(boom).toHaveBeenCalledTimes(1);

    const empty = createRankingLoader({ cache: memoryCache().cache, now: () => start });
    expect(await empty("new", "all", boom)).toBeNull();
    log.mockRestore();
  });

  it("집계 기준일은 서울 시간의 어제", () => {
    expect(seoulYesterday(new Date("2026-12-03T15:30:00Z"))).toBe("2026-12-03");
    expect(seoulYesterday(new Date("2026-12-03T14:30:00Z"))).toBe("2026-12-02");
  });
});

describe("검색 제한과 짧은 캐시", () => {
  it("분당 20회까지, 넘으면 남은 초", () => {
    let at = 0;
    const limit = createRateLimiter(20, 60_000, () => at);
    for (let i = 0; i < 20; i++) expect(limit("ip")).toBe(0);
    at = 15_000;
    expect(limit("ip")).toBe(45);
    expect(limit("other")).toBe(0);
    at = 60_000;
    expect(limit("ip")).toBe(0);
  });

  it("10분 안의 같은 키는 한 번만, 실패는 남기지 않는다", async () => {
    const memo = createMemo<number>(1000);
    const load = vi.fn(async () => 1);
    await memo("a", load);
    await memo("a", load);
    expect(load).toHaveBeenCalledTimes(1);

    await expect(memo("b", async () => { throw new Error("x"); })).rejects.toThrow("x");
    await expect(memo("b", async () => 2)).resolves.toBe(2);
  });
});
