import "server-only";

// 예스24 호출의 서버 진입점. 키·사용량 기록·캐시를 여기서 묶는다.
// admin 클라이언트: ranking_cache는 service_role만 접근(DB 설계서 6.3), 사용량·하루 한도 함수도 service_role 전용.
// 호출 실패는 external_errors에 서비스와 오류 코드만 남긴다(A-08).
import { errorCode } from "@/lib/external-errors";
import { dailyLimit } from "@/lib/external-limits";
import { getStoreContext } from "@/lib/store/context";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { createYes24Client, YES24_ROOT_CATEGORY } from "./client";
import { createMemo } from "./memo";
import { createRankingLoader, type RankingCache, type RankingPayload } from "./ranking";
import type { RankingKind, SearchSort, Yes24Book, Yes24Category, Yes24SearchResult } from "./types";

/** 하루 한도 안이면 true. 판정에 실패하면 조회는 계속한다. */
async function allow(slug: string) {
  const member = !!(await getStoreContext(slug).catch(() => null));
  const { data, error } = await createAdminClient().rpc("take_external_call", { p_service: "yes24", p_limit: dailyLimit("yes24", member) });
  if (error) console.error("예스24 하루 한도 확인 실패", error.message);
  return error ? true : data;
}

function client(slug: string) {
  return createYes24Client({
    apiKey: process.env.YES24_API_KEY,
    // 테스트에서 목 서버로 바꿀 때만 설정한다
    baseUrl: process.env.YES24_BASE_URL || undefined,
    allow: () => allow(slug),
    onCall: async () => {
      const { error } = await createAdminClient().rpc("record_yes24_call", { p_slug: slug });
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
      const { error: failed } = await createAdminClient().from("external_errors").insert({ service: "yes24", detail: errorCode(error) });
      if (failed) console.error("외부 오류 기록 실패", failed.message);
    } catch (failed) {
      console.error("외부 오류 기록 실패", failed);
    }
    throw error;
  }
}

const TEN_MINUTES = 10 * 60 * 1000;
const searchMemo = createMemo<Yes24SearchResult>(TEN_MINUTES);
const detailMemo = createMemo<Yes24Book | null>(TEN_MINUTES);
const categoryMemo = createMemo<Yes24Category[]>(6 * 60 * 60 * 1000);

export const yes24Search = (slug: string, query: string, page: number, sort: SearchSort = "default") =>
  searchMemo(`${sort}|${page}|${query}`, () => track(client(slug).search(query, page, sort)));

export const yes24Detail = (slug: string, isbn13: string) => detailMemo(isbn13, () => track(client(slug).detail(isbn13)));

/** 분야 목록을 못 받으면 분야 필터만 감춘다 */
export const yes24Categories = (slug: string) =>
  categoryMemo("all", () => track(client(slug).categories())).catch((error) => {
    console.error("예스24 분야 조회 실패", error);
    return [] as Yes24Category[];
  });

const rankingCache: RankingCache = {
  async read({ kind, period, category }) {
    const { data, error } = await createAdminClient()
      .from("ranking_cache")
      .select("payload, fetched_at, expires_at")
      .match({ kind, period, category })
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data && { payload: data.payload as unknown as RankingPayload, fetchedAt: data.fetched_at, expiresAt: data.expires_at };
  },
  async write(key, value) {
    // (kind, period, category)당 한 행만 덮어쓴다: 순위 이력은 남기지 않는다
    const { error } = await createAdminClient()
      .from("ranking_cache")
      .upsert(
        { ...key, payload: value.payload as unknown as NonNullable<Json>, fetched_at: value.fetchedAt, expires_at: value.expiresAt },
        { onConflict: "kind,period,category" },
      );
    if (error) throw new Error(error.message);
  },
};

const loadRanking = createRankingLoader({ cache: rankingCache });

/** category는 "all" 또는 yes24Categories()의 id. 임의 값으로 호출·캐시가 늘지 않게 호출하는 쪽이 검사한다. */
export const getRanking = (slug: string, kind: RankingKind, category: string) =>
  loadRanking(kind, category, (date) =>
    track(client(slug).ranking(kind, category === "all" ? YES24_ROOT_CATEGORY : category, date)),
  );
