// 도서관 정보나루 Open API (https://www.data4library.kr/apiUtilization). 서버에서만 쓴다: 키를 넣는 쪽은 server.ts.
import { z } from "zod";
import { PAGE_SIZE } from "@/lib/yes24/types";
import { isFiltered, type LoanFilter } from "./filters";
import type { BookLoanInfo, Library, LibraryPage, LoanAvailability, LoanBook } from "./types";

export const DATA4LIBRARY_TIMEOUT_MS = 5000;
/** 지역·연령 조건 조회는 정보나루가 느리다(실측 2~17초). 조건마다 하루 한 번만 부르므로 오래 기다린다. */
export const DATA4LIBRARY_FILTER_TIMEOUT_MS = 30_000;

/** message는 화면 문구, detail은 로그용 (예스24 클라이언트와 같은 모양) */
export class Data4LibraryError extends Error {
  constructor(readonly detail: string) {
    super("도서관 정보를 불러오지 못했어요.");
    this.name = "Data4LibraryError";
  }
}

const docSchema = z.object({
  doc: z.object({
    ranking: z.coerce.number(),
    bookname: z.string(),
    authors: z.string().nullish(),
    publisher: z.string().nullish(),
    publication_year: z.string().nullish(),
    isbn13: z.string().nullish(),
    bookImageURL: z.string().nullish(),
    loan_count: z.coerce.number(),
    class_nm: z.string().nullish(),
  }),
});
const responseSchema = z.object({
  response: z.object({
    errCode: z.string().nullish(),
    error: z.string().nullish(),
    docs: z.array(docSchema).nullish(),
  }),
});

const analysisSchema = z.object({
  response: z.object({
    errCode: z.string().nullish(),
    book: z.object({ loanCnt: z.coerce.number().nullish() }).nullish(),
    loanHistory: z.array(z.object({ loan: z.object({ month: z.string(), loanCnt: z.coerce.number(), ranking: z.coerce.number().nullish() }) })).nullish(),
    loanGrps: z.array(z.object({ loanGrp: z.object({ age: z.string().nullish(), gender: z.string().nullish(), loanCnt: z.coerce.number() }) })).nullish(),
    coLoanBooks: z
      .array(z.object({ book: z.object({
        bookname: z.string(), authors: z.string().nullish(), publisher: z.string().nullish(), publication_year: z.string().nullish(), isbn13: z.string().nullish(),
      }) }))
      .nullish(),
  }),
});

const librariesSchema = z.object({
  response: z.object({
    numFound: z.coerce.number().nullish(),
    libs: z
      .array(z.object({ lib: z.object({
        libCode: z.coerce.string(), libName: z.string(), address: z.string().nullish(), tel: z.string().nullish(),
        homepage: z.string().nullish(), closed: z.string().nullish(), operatingTime: z.string().nullish(),
      }) }))
      .nullish(),
  }),
});
const existSchema = z.object({ response: z.object({ result: z.object({ hasBook: z.string(), loanAvailable: z.string() }).nullish() }) });

/** 정보나루는 값이 없으면 "-"나 빈 칸을 준다 */
const blank = (value: string | null | undefined) => {
  const text = value?.trim();
  return text && text !== "-" ? text : null;
};

function toLibrary({ lib }: z.infer<typeof librariesSchema>["response"]["libs"] extends (infer L)[] | null | undefined ? L : never): Library {
  const homepage = blank(lib.homepage);
  return {
    code: lib.libCode,
    name: lib.libName.trim(),
    address: blank(lib.address) ?? "",
    tel: blank(lib.tel),
    // 화면에서 링크로 쓰므로 http(s)만 받는다
    homepage: homepage && /^https?:\/\//i.test(homepage) ? homepage : null,
    closed: blank(lib.closed),
    operatingTime: blank(lib.operatingTime),
  };
}

/** 연령 표기를 사람이 읽는 말로. 정보나루는 연령을 모르는 대출을 빈 값으로 준다. */
const AGE_LABEL = (age: string | null | undefined) => (age?.trim() ? age.replace("60대이상", "60대 이상") : "연령 미상");

/** "2026년 11월" → "2026.11" */
const monthLabel = (raw: string) => raw.replace(/^(\d{4})년\s*(\d{1,2})월$/, (_, y: string, m: string) => `${y}.${m.padStart(2, "0")}`);

function toLoanInfo(data: z.infer<typeof analysisSchema>["response"]): BookLoanInfo | null {
  const months = (data.loanHistory ?? []).map(({ loan }) => ({ label: monthLabel(loan.month), count: loan.loanCnt, rank: loan.ranking ?? null }));
  const byAge = new Map<string, number>();
  const byGender = new Map<string, number>();
  for (const { loanGrp } of data.loanGrps ?? []) {
    byAge.set(AGE_LABEL(loanGrp.age), (byAge.get(AGE_LABEL(loanGrp.age)) ?? 0) + loanGrp.loanCnt);
    const gender = loanGrp.gender?.trim() || "성별 미상";
    byGender.set(gender, (byGender.get(gender) ?? 0) + loanGrp.loanCnt);
  }
  const rank = (map: Map<string, number>) => [...map].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
  const coLoaned = (data.coLoanBooks ?? []).flatMap(({ book }) => {
    const isbn13 = book.isbn13?.trim() ?? "";
    return /^\d{13}$/.test(isbn13)
      ? [{ isbn13, ...splitTitle(book.bookname), author: cleanAuthors(book.authors), publisher: book.publisher?.trim() ?? "", publishYear: book.publication_year?.trim() || null }]
      : [];
  }).map(({ isbn13, title, author, publisher, publishYear }) => ({ isbn13, title, author, publisher, publishYear }));
  const totalLoans = data.book?.loanCnt ?? months.reduce((sum, m) => sum + m.count, 0);
  // 대출 기록이 전혀 없는 책(정보나루에 없는 ISBN 포함)은 보여 줄 것이 없다
  if (totalLoans === 0 && months.every((m) => m.count === 0)) return null;
  return { totalLoans, months, ages: rank(byAge), genders: rank(byGender), coLoaned: coLoaned.slice(0, 5) };
}

/** "소년이 온다 :한강 장편소설 " → 제목과 부제. 정보나루는 부제를 " :" 뒤에 붙여 준다. */
export function splitTitle(raw: string) {
  const [title, ...rest] = raw.split(/\s:/);
  const subtitle = rest.join(" :").trim();
  return { title: title.trim(), subtitle: subtitle || null };
}

/** "지은이: 한강" → "한강" */
export const cleanAuthors = (raw: string | null | undefined) => (raw ?? "").replace(/^(지은이|저자)\s*:\s*/, "").trim();

function toBook(item: z.infer<typeof docSchema>["doc"]): LoanBook {
  const { title, subtitle } = splitTitle(item.bookname);
  const isbn13 = item.isbn13?.trim() ?? "";
  return {
    rank: item.ranking,
    isbn13: /^\d{13}$/.test(isbn13) ? isbn13 : null,
    title,
    subtitle,
    author: cleanAuthors(item.authors),
    publisher: item.publisher?.trim() ?? "",
    publishYear: item.publication_year?.trim() || null,
    // 혼합 콘텐츠로 막히지 않게 https로 바꾼다
    coverUrl: item.bookImageURL ? item.bookImageURL.replace(/^http:\/\//, "https://") : null,
    loanCount: item.loan_count,
    category: item.class_nm?.trim() || null,
  };
}

export type Data4LibraryClientOptions = {
  apiKey: string | undefined;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  /** 실제로 요청을 보낼 때마다 한 번 (사용량 기록) */
  onCall?: () => Promise<void>;
  /** false면 요청을 보내지 않는다(공용 키의 하루 한도) */
  allow?: () => Promise<boolean>;
  timeoutMs?: number;
};

export function createData4LibraryClient({
  apiKey,
  baseUrl = "https://data4library.kr/api",
  fetchImpl = fetch,
  onCall,
  allow,
  timeoutMs = DATA4LIBRARY_TIMEOUT_MS,
}: Data4LibraryClientOptions) {
  async function get<T>(path: string, params: Record<string, string>, schema: z.ZodType<T>, timeout = timeoutMs): Promise<T> {
    if (!apiKey) throw new Data4LibraryError("DATA4LIBRARY_API_KEY가 설정되지 않았습니다.");
    if (allow && !(await allow())) throw new Data4LibraryError("일일 호출 한도 초과");
    const url = `${baseUrl}${path}?${new URLSearchParams({ authKey: apiKey, format: "json", ...params })}`;
    // 사용량 기록이 실패해도 조회는 계속한다
    const counted = onCall?.().catch((error) => console.error("정보나루 사용량 기록 실패", error));
    try {
      const response = await fetchImpl(url, { cache: "no-store", signal: AbortSignal.timeout(timeout) });
      if (!response.ok) throw new Data4LibraryError(`${path} ${response.status}`);
      const body: unknown = await response.json();
      const parsed = schema.parse(body);
      const failure = (parsed as { response?: { errCode?: string | null } }).response?.errCode;
      // 오류 코드만 남긴다(메시지에 키·조건이 섞이지 않게)
      if (failure) throw new Data4LibraryError(`${path} 200 ${failure.replace(/[^A-Za-z0-9_]/g, "").toUpperCase()}`);
      return parsed;
    } catch (error) {
      if (error instanceof Data4LibraryError) throw error;
      throw new Data4LibraryError(`${path} ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      await counted;
    }
  }

  return {
    /** 책을 소장한 도서관. region은 filters.ts의 지역 코드, page는 1부터. */
    async librariesByBook(isbn13: string, region: string, page: number, pageSize: number): Promise<LibraryPage> {
      const data = await get(
        "/libSrchByBook",
        { isbn: isbn13, region, pageNo: String(page), pageSize: String(pageSize) },
        librariesSchema,
      );
      const libs = data.response.libs ?? [];
      return { total: data.response.numFound ?? libs.length, libraries: libs.map(toLibrary) };
    },

    /** 도서관 한 곳의 소장·대출 가능 여부(실시간에 가까운 값이라 짧게만 캐시한다) */
    async loanAvailability(libCode: string, isbn13: string): Promise<LoanAvailability> {
      const data = await get("/bookExist", { libCode, isbn13 }, existSchema);
      const result = data.response.result;
      return { hasBook: result?.hasBook === "Y", loanAvailable: result?.loanAvailable === "Y" };
    },

    /** 도서별 이용분석: 누적·월별 대출, 연령·성별, 함께 대출된 도서. 대출 기록이 없으면 null. */
    async bookLoanInfo(isbn13: string): Promise<BookLoanInfo | null> {
      const data = await get("/usageAnalysisList", { isbn13 }, analysisSchema);
      return toLoanInfo(data.response);
    },

    /** 인기대출도서. 배열 순서가 곧 순위다. 날짜는 yyyy-MM-dd. filter의 코드는 filters.ts의 목록 값이어야 한다. */
    async loanRanking(startDt: string, endDt: string, filter: LoanFilter = { region: "", age: "" }, pageSize = PAGE_SIZE): Promise<LoanBook[]> {
      const params: Record<string, string> = { startDt, endDt, pageNo: "1", pageSize: String(pageSize) };
      if (filter.region) params.region = filter.region;
      if (filter.age) params.age = filter.age;
      const data = await get("/loanItemSrch", params, responseSchema, isFiltered(filter) ? Math.max(timeoutMs, DATA4LIBRARY_FILTER_TIMEOUT_MS) : timeoutMs);
      return (data.response.docs ?? []).map((d) => toBook(d.doc));
    },
  };
}
