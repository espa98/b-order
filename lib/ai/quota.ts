// 한도 판정 결과 → 화면 문구 (요구사항 0.4 E-RATE, E-LIMIT)
import { eRate } from "@/lib/messages";

export type Quota = {
  allowed: boolean;
  reason?: "RATE" | "LIMIT_DAY" | "LIMIT_PUBLIC" | "LIMIT_STORE" | "FORBIDDEN" | "NOT_FOUND";
  caller?: "admin" | "member" | "public";
  retry_after?: number;
  limit?: number;
};

export type AiFailure = {
  ok: false;
  kind: "rate" | "limit" | "ai" | "bot" | "input";
  message: string;
};

export const E_AI_SEARCH = "지금은 AI 검색이 어려워요";
export const E_AI_CONTENT = "초안을 만들지 못했어요. 직접 작성하거나 다시 시도해 주세요";
export const E_AI_VISITOR_LIMIT = "오늘은 AI 검색을 더 쓸 수 없어요. 일반 검색을 이용해 주세요";

export function quotaFailure(quota: Quota): AiFailure {
  if (quota.reason === "RATE") return { ok: false, kind: "rate", message: eRate(quota.retry_after ?? 60) };
  // 방문자에게는 한도 숫자를 알리지 않는다
  if (quota.caller === "public" && quota.reason?.startsWith("LIMIT")) {
    return { ok: false, kind: "limit", message: E_AI_VISITOR_LIMIT };
  }
  if (quota.reason === "LIMIT_STORE") {
    return { ok: false, kind: "limit", message: `이번 달 AI 한도(${quota.limit})를 모두 썼어요. 요금제를 바꾸면 더 쓸 수 있어요.` };
  }
  return { ok: false, kind: "input", message: "AI 기능을 사용할 수 없어요." };
}
