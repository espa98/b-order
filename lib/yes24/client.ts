// 예스24 Open API (https://developers.yes24.com/docs). 서버에서만 쓴다: 키를 넣는 쪽은 server.ts.
import { z } from "zod";
import { plainText } from "./text";
import { E_EXT } from "@/lib/messages";
import { PAGE_SIZE, SEARCH_SORTS, type RankingKind, type SearchSort, type Yes24Book, type Yes24Category, type Yes24SearchResult } from "./types";

export const YES24_TIMEOUT_MS = 5000;
/** 국내도서 */
export const YES24_ROOT_CATEGORY = "001";

/** message는 화면 문구(E-EXT), detail은 로그용 */
export class Yes24Error extends Error {
  constructor(readonly detail: string) {
    super(E_EXT);
    this.name = "Yes24Error";
  }
}

// 오류가 아니라 "결과 없음"인 코드. PARAM_007은 검색어의 허용되지 않는 문자.
const EMPTY_CODES = new Set(["SEARCH_001", "GOODS_001", "GOODS_002", "BEST_001", "NEW_001", "CATEGORY_001", "PARAM_007"]);

const itemSchema = z.object({
  itemId: z.coerce.string().min(1),
  title: z.string(),
  subTitle: z.string().nullish(),
  starScore: z.coerce.number().nullish(),
  author: z.string().nullish(),
  publisher: z.string().nullish(),
  isbn13: z.string().nullish(),
  publishDate: z.string().nullish(),
  shopPrice: z.coerce.number().nullish(),
  contentDetail: z.object({ bookIntroduction: z.string().nullish(), tableOfContents: z.string().nullish() }).nullish(),
});
const listSchema = z.object({ items: z.array(itemSchema), totalCount: z.coerce.number().nullish() });
const categorySchema = z.array(
  z.object({ categoryId: z.string(), categoryName: z.string(), categoryFullPath: z.string() }),
);

/** 책 소개·목차는 상세 조회에서만 담는다(목록·순위 캐시가 커지지 않게) */
function toBook(item: z.infer<typeof itemSchema>, withContent = false): Yes24Book {
  const isbn13 = item.isbn13?.trim() ?? "";
  return {
    goodsNo: item.itemId,
    isbn13: /^\d{13}$/.test(isbn13) ? isbn13 : null,
    title: item.title,
    subtitle: item.subTitle?.trim() || null,
    // 0은 평점 없음
    rating: item.starScore ? item.starScore : null,
    author: item.author ?? "",
    publisher: item.publisher ?? "",
    // 실제 응답은 yyyyMMdd다
    publishDate: item.publishDate?.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3") || null,
    listPrice: item.shopPrice ? Math.round(item.shopPrice) : null,
    ...(withContent
      ? { introduction: plainText(item.contentDetail?.bookIntroduction), toc: plainText(item.contentDetail?.tableOfContents) }
      : {}),
  };
}

export type Yes24ClientOptions = {
  apiKey: string | undefined;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  /** 실제로 요청을 보낼 때마다 한 번 (사용량 기록) */
  onCall?: () => Promise<void>;
  /** false면 요청을 보내지 않는다(공용 키의 하루 한도) */
  allow?: () => Promise<boolean>;
  timeoutMs?: number;
};

export function createYes24Client({
  apiKey,
  baseUrl = "https://apis.yes24.com/v1",
  fetchImpl = fetch,
  onCall,
  allow,
  timeoutMs = YES24_TIMEOUT_MS,
}: Yes24ClientOptions) {
  /** 결과 없음이면 null */
  async function get<T>(path: string, params: Record<string, string>, schema: z.ZodType<T>): Promise<T | null> {
    if (!apiKey) throw new Yes24Error("YES24_API_KEY가 설정되지 않았습니다.");
    if (allow && !(await allow())) throw new Yes24Error("일일 호출 한도 초과");
    const url = `${baseUrl}${path}?${new URLSearchParams(params)}`;
    // 사용량 기록이 실패해도 조회는 계속한다
    const counted = onCall?.().catch((error) => console.error("예스24 사용량 기록 실패", error));
    try {
      const response = await fetchImpl(url, {
        headers: { "X-Api-Key": apiKey },
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      const body = (await response.json()) as { success?: boolean; errorCode?: string | null; data?: unknown };
      if (body.errorCode && EMPTY_CODES.has(body.errorCode)) return null;
      if (!response.ok || !body.success) throw new Yes24Error(`${path} ${response.status} ${body.errorCode ?? ""}`);
      // 목록 응답은 data.items, 분야 목록은 data.data 배열
      return schema.parse(body.data);
    } catch (error) {
      if (error instanceof Yes24Error) throw error;
      throw new Yes24Error(`${path} ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      await counted;
    }
  }

  // 부제목(subTitle)은 detail=Y일 때만 내려온다
  const listParams = (extra: Record<string, string>) => ({ pageSize: String(PAGE_SIZE), detail: "Y", ...extra });

  return {
    /** 제목·저자·출판사 키워드 검색 (API에 항목별 검색은 없다) */
    async search(query: string, page = 1, sort: SearchSort = "default"): Promise<Yes24SearchResult> {
      const sortParam: Record<string, string> = sort === "default" ? {} : { sort: SEARCH_SORTS.find((s) => s.value === sort)!.param };
      const data = await get("/goods/itemList", listParams({ query, category: "BOOK", page: String(page), ...sortParam }), listSchema);
      const books = data?.items.map((item) => toBook(item)) ?? [];
      return { books, total: data?.totalCount ?? books.length };
    },

    async detail(isbn13: string): Promise<Yes24Book | null> {
      const data = await get("/goods/itemDetail", { searchType: "ISBN13", query: isbn13, detail: "Y" }, listSchema);
      return data?.items[0] ? toBook(data.items[0], true) : null;
    },

    /** 배열 순서가 곧 순위다. date(yyyy-MM-dd)는 일별·월별에만 쓴다. */
    async ranking(kind: RankingKind, categoryId = YES24_ROOT_CATEGORY, date?: string): Promise<Yes24Book[]> {
      const path = {
        realtime: "/category/bestsellerRealtime",
        daily: "/category/bestsellerDaily",
        monthly: "/category/bestsellerMonthly",
        steady: "/category/bestsellerSteady",
        new: "/category/newproduct",
      }[kind];
      const dated = date && (kind === "daily" || kind === "monthly");
      const data = await get(path, listParams({ categoryId, page: "1", ...(dated ? { date } : {}) }), listSchema);
      return data?.items.map((item) => toBook(item)) ?? [];
    },

    /** 국내도서 바로 아래 분야. ID 자릿수가 일정하지 않아 경로("국내도서>소설")로 판별한다. */
    async categories(): Promise<Yes24Category[]> {
      const data = await get("/category/list", {}, z.union([categorySchema, z.object({ data: categorySchema })]));
      const list = data === null ? [] : Array.isArray(data) ? data : data.data;
      return list
        .filter((c) => c.categoryId.startsWith(YES24_ROOT_CATEGORY) && c.categoryFullPath.split(">").length === 2)
        .map((c) => ({ id: c.categoryId, name: c.categoryName }));
    },
  };
}
