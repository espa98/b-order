import "server-only";

// 정보나루 호출의 서버 진입점. 키·사용량 기록·캐시를 여기서 묶는다.
// admin 클라이언트: ranking_cache는 service_role만 접근(DB 설계서 6.3), 사용량·하루 한도 함수도 service_role 전용.
// 호출 실패는 external_errors에 서비스와 오류 코드만 남긴다(A-08).
import { errorCode } from "@/lib/external-errors";
import { dailyLimit } from "@/lib/external-limits";
import { getStoreContext } from "@/lib/store/context";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { createData4LibraryClient } from "./client";
import { LOAN_AGES, LOAN_REGIONS, loanFilterKey, loanFilterLabel, type LoanFilter } from "./filters";
import { createCachedLoader, type CacheStore } from "./cached-loader";
import { createMemo } from "@/lib/yes24/memo";
import { createLoanLoader, type LoanCache } from "./loader";
import { LIBRARY_PAGE_SIZE, type BookLoanInfo, type LibraryPage, type LoanAvailability, type LoanRanking } from "./types";

/** 하루 한도 안이면 true. 판정에 실패하면 조회는 계속한다. slug가 없으면(크론) 방문자 몫으로 센다. */
async function allow(slug?: string) {
  const member = !!slug && !!(await getStoreContext(slug).catch(() => null));
  const { data, error } = await createAdminClient().rpc("take_external_call", { p_service: "library", p_limit: dailyLimit("library", member) });
  if (error) console.error("정보나루 하루 한도 확인 실패", error.message);
  return error ? true : data;
}

function client(slug: string) {
  return createData4LibraryClient({
    apiKey: process.env.DATA4LIBRARY_API_KEY,
    allow: () => allow(slug),
    onCall: async () => {
      const { error } = await createAdminClient().rpc("record_library_call", { p_slug: slug });
      if (error) throw new Error(error.message);
    },
  });
}

/** 기록에 실패해도 원래 오류를 그대로 던진다 */
async function track<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    try {
      const { error: failed } = await createAdminClient().from("external_errors").insert({ service: "library", detail: errorCode(error) });
      if (failed) console.error("외부 오류 기록 실패", failed.message);
    } catch (failed) {
      console.error("외부 오류 기록 실패", failed);
    }
    throw error;
  }
}

// 모든 서점이 같은 순위를 본다: (kind, period, category) 한 행. 조건별 순위는 category에 조건 키(filters.ts)를 담는다.
const keyOf = (category: string) => ({ kind: "library", period: "none", category }) as const;

const loanCache: LoanCache = {
  async read(category) {
    const { data, error } = await createAdminClient().from("ranking_cache").select("payload, fetched_at, expires_at").match(keyOf(category)).maybeSingle();
    if (error) throw new Error(error.message);
    return data && { payload: data.payload as unknown as LoanRanking, fetchedAt: data.fetched_at, expiresAt: data.expires_at };
  },
  async write(category, value) {
    const { error } = await createAdminClient()
      .from("ranking_cache")
      .upsert(
        { ...keyOf(category), payload: value.payload as unknown as NonNullable<Json>, fetched_at: value.fetchedAt, expires_at: value.expiresAt },
        { onConflict: "kind,period,category" },
      );
    if (error) throw new Error(error.message);
  },
};

const loadLoanRanking = createLoanLoader({ cache: loanCache });

/** filter는 parseLoanFilter를 거친 값이어야 한다(임의 값으로 호출·캐시가 늘지 않게) */
export const getLoanRanking = (slug: string, filter: LoanFilter) =>
  loadLoanRanking(loanFilterKey(filter), loanFilterLabel(filter), (start, end) => track(client(slug).loanRanking(start, end, filter)));

/**
 * 크론이 하루 한 번 부른다: 전국·지역별·연령별 순위를 미리 받아 둔다(조건 조회가 느려서, 첫 방문자가 기다리지 않게).
 * 서점 없이 도는 호출이라 서점별 호출 수(record_library_call)는 세지 않는다. 실패는 external_errors에 남는다.
 * 지역×연령 조합은 데우지 않는다(처음 고르는 사람이 한 번 기다린다).
 */
export async function warmLoanRankings() {
  const filters: LoanFilter[] = [
    { region: "", age: "" },
    ...LOAN_REGIONS.map(([region]) => ({ region, age: "" })),
    ...LOAN_AGES.map(([age]) => ({ region: "", age })),
  ];
  const plain = createData4LibraryClient({ apiKey: process.env.DATA4LIBRARY_API_KEY, allow: () => allow() });
  let ok = 0;
  let failed = 0;
  // 정보나루에 한꺼번에 몰리지 않게 3건씩
  for (let i = 0; i < filters.length; i += 3) {
    await Promise.all(
      filters.slice(i, i + 3).map(async (filter) => {
        const result = await loadLoanRanking(loanFilterKey(filter), loanFilterLabel(filter), (start, end) => track(plain.loanRanking(start, end, filter)), true);
        if (result && !result.stale) ok++;
        else failed++;
      }),
    );
  }
  return { ok, failed };
}

// 도서 상세의 대출 정보: ISBN마다 한 행(kind 'library_book'), 24시간. 정보가 없는 책도 빈 값으로 저장해 같은 ISBN을 매번 부르지 않는다.
type BookLoanPayload = { info: BookLoanInfo | null };

const bookLoanCache: CacheStore<BookLoanPayload> = {
  async read(isbn13) {
    const { data, error } = await createAdminClient()
      .from("ranking_cache")
      .select("payload, fetched_at, expires_at")
      .match({ kind: "library_book", period: "none", category: isbn13 })
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data && { payload: data.payload as unknown as BookLoanPayload, fetchedAt: data.fetched_at, expiresAt: data.expires_at };
  },
  async write(isbn13, value) {
    const { error } = await createAdminClient()
      .from("ranking_cache")
      .upsert(
        { kind: "library_book", period: "none", category: isbn13, payload: value.payload as unknown as NonNullable<Json>, fetched_at: value.fetchedAt, expires_at: value.expiresAt },
        { onConflict: "kind,period,category" },
      );
    if (error) throw new Error(error.message);
  },
};

const loadBookLoan = createCachedLoader<BookLoanPayload>({ cache: bookLoanCache, label: "도서 대출 정보" });

/** isbn13은 13자리 숫자여야 한다(호출하는 쪽이 검사). 정보가 없거나 못 가져오면 null. */
export async function getBookLoanInfo(slug: string, isbn13: string): Promise<BookLoanInfo | null> {
  const result = await loadBookLoan(isbn13, async () => ({ info: await track(client(slug).bookLoanInfo(isbn13)) }));
  return result?.info ?? null;
}

// 소장 도서관: 조합(ISBN·지역·쪽)이 많아 DB에는 두지 않고 서버 메모리에 짧게 둔다. 대출 가능 여부는 더 짧게.
// 호출하는 쪽이 IP별 요청 제한(rate.ts)을 건다. 정보나루 공용 키 한도는 1일 30,000건이다.
const librariesMemo = createMemo<LibraryPage>(60 * 60 * 1000);
const availabilityMemo = createMemo<LoanAvailability>(5 * 60 * 1000);

/** isbn13·region·page는 호출하는 쪽이 검사한다(13자리 숫자, filters.ts의 지역 코드, 1 이상). 실패하면 던진다. */
export const findLibraries = (slug: string, isbn13: string, region: string, page: number) =>
  librariesMemo(`${isbn13}|${region}|${page}`, () => track(client(slug).librariesByBook(isbn13, region, page, LIBRARY_PAGE_SIZE)));

export const checkLoanAvailability = (slug: string, libCode: string, isbn13: string) =>
  availabilityMemo(`${libCode}|${isbn13}`, () => track(client(slug).loanAvailability(libCode, isbn13)));
