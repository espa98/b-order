import "server-only";

// AI 라우트 공통. admin 클라이언트는 사용량 판정·기록, 플랫폼 설정 읽기, AI 오류 기록에만 쓴다(service_role 전용).
import { errorCode } from "@/lib/external-errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { createGeminiClient, type GenerateJson } from "./client";
import type { Quota } from "./quota";

/** 기록에 실패해도 AI 오류 처리는 계속한다. 질문·응답은 남기지 않는다(A-08). */
async function recordAiError(error: unknown) {
  try {
    const { error: failed } = await createAdminClient().from("external_errors").insert({ service: "ai", detail: errorCode(error) });
    if (failed) console.error("외부 오류 기록 실패", failed.message);
  } catch (failed) {
    console.error("외부 오류 기록 실패", failed);
  }
}

export const generateJson = (): GenerateJson => {
  const generate = createGeminiClient({
    apiKey: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL || undefined,
    // 테스트에서 목 서버로 바꿀 때만 설정한다
    baseUrl: process.env.GEMINI_BASE_URL || undefined,
  });
  return async (request) => {
    try {
      return await generate(request);
    } catch (error) {
      await recordAiError(error);
      throw error;
    }
  };
};

export type AiRequester = { userId?: string; ipHash?: string; sessionKey?: string };

/** 로그인 사용자 id. 역할 판정은 DB 함수가 한다. */
export async function currentUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user?.id;
}

const args = (slug: string, kind: "search" | "content", who: AiRequester) => ({
  p_slug: slug,
  p_kind: kind,
  p_user: who.userId,
  p_ip_hash: who.ipHash,
  p_session_key: who.sessionKey,
});

/** AI를 부르기 전에: 판정하고 한 번으로 기록한다 */
export async function recordAiUsage(
  slug: string, kind: "search" | "content", who: AiRequester, query: string, cacheHit = false,
): Promise<Quota> {
  const { data, error } = await createAdminClient().rpc("record_ai_usage", {
    ...args(slug, kind, who), p_query: query, p_cache_hit: cacheHit,
  });
  if (error) throw new Error(`AI 사용량 기록 실패: ${error.message}`);
  return data as Quota;
}

/** platform_settings.yes24_data_to_ai (기본 false) */
export async function yes24DataToAi() {
  const { data, error } = await createAdminClient().from("platform_settings").select("yes24_data_to_ai").single();
  if (error) console.error("플랫폼 설정 조회 실패", error);
  return data?.yes24_data_to_ai === true;
}
