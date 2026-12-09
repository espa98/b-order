import "server-only";

// 정보나루 호출의 서버 진입점. 키·사용량 기록·캐시를 여기서 묶는다.
// admin 클라이언트: ranking_cache는 service_role만 접근(DB 설계서 6.3), 사용량 함수도 service_role 전용.
// 호출 실패는 external_errors에 서비스와 오류 코드만 남긴다(A-08).
import { errorCode } from "@/lib/external-errors";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { createData4LibraryClient } from "./client";
import { createLoanLoader, type LoanCache } from "./loader";
import type { LoanRanking } from "./types";

function client(slug: string) {
  return createData4LibraryClient({
    apiKey: process.env.DATA4LIBRARY_API_KEY,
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

// 모든 서점이 같은 순위를 본다: (kind, period, category) 한 행. 조건별 순위는 category에 키를 담는다.
const KEY = { kind: "library", period: "none", category: "all" } as const;

const loanCache: LoanCache = {
  async read() {
    const { data, error } = await createAdminClient().from("ranking_cache").select("payload, fetched_at, expires_at").match(KEY).maybeSingle();
    if (error) throw new Error(error.message);
    return data && { payload: data.payload as unknown as LoanRanking, fetchedAt: data.fetched_at, expiresAt: data.expires_at };
  },
  async write(value) {
    const { error } = await createAdminClient()
      .from("ranking_cache")
      .upsert(
        { ...KEY, payload: value.payload as unknown as NonNullable<Json>, fetched_at: value.fetchedAt, expires_at: value.expiresAt },
        { onConflict: "kind,period,category" },
      );
    if (error) throw new Error(error.message);
  },
};

const loadLoanRanking = createLoanLoader({ cache: loanCache });

export const getLoanRanking = (slug: string) =>
  loadLoanRanking((start, end) => track(client(slug).loanRanking(start, end)));
