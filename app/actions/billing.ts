"use server";

// 요금제 변경·결제 수단·해지 서버 액션 (E-04, E-05). 대표만. 쓰기는 DB 함수가, 결제사 호출은 lib/billing/server가 한다.
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { businessInfoSchema } from "@/lib/billing/business";
import { getProvider } from "@/lib/billing/provider";
import { chargeStore, registerPaymentMethod } from "@/lib/billing/server";
import { errorMessage, E_SAVE } from "@/lib/errors";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

export type BillingResult = { ok: true; message: string; warning?: string } | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });
const done = (message: string, warning?: string) => {
  revalidatePath("/s/[slug]", "layout");
  return { ok: true as const, message, warning };
};
const E_PASSWORD = "비밀번호가 올바르지 않아요.";
const E_PROVIDER = "결제 연동을 준비하고 있어요. 곧 이용할 수 있어요.";

async function owner(slug: string) {
  const ctx = await requireStoreContext(slug);
  return ctx.role === "owner" ? ctx : null;
}

export async function changePlan(slug: string, plan: string): Promise<BillingResult> {
  const ctx = await owner(slug);
  if (!ctx) return fail(errorMessage({ message: "OWNER_ONLY" }));
  if (!z.string().min(1).max(20).safeParse(plan).success) return fail(errorMessage({ message: "INVALID_INPUT" }));
  const { error } = await (await createClient()).rpc("change_plan", { p_store: ctx.store.id, p_plan: plan });
  return error ? fail(errorMessage(error)) : done("요금제를 바꿨어요.");
}

/** 사업자 정보 저장(Q-05): 유료 전환(결제 수단 등록) 전에 필요하다 */
export async function saveBusinessInfo(slug: string, values: unknown): Promise<BillingResult> {
  const ctx = await owner(slug);
  if (!ctx) return fail(errorMessage({ message: "OWNER_ONLY" }));
  const parsed = businessInfoSchema.safeParse(values);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const { error } = await (await createClient()).rpc("save_business_info", {
    p_store: ctx.store.id,
    p_info: { business_no: parsed.data.businessNo, business_name: parsed.data.businessName, representative_name: parsed.data.representativeName },
  });
  return error ? fail(errorMessage(error)) : done("사업자 정보를 저장했어요.");
}

/** authKey는 결제사 화면에서 받은 인증 값이다(개발용 목 결제사는 ok-…/fail-…) */
export async function registerMethod(slug: string, authKey: string): Promise<BillingResult> {
  const ctx = await owner(slug);
  if (!ctx) return fail(errorMessage({ message: "OWNER_ONLY" }));
  if (!(await getProvider())) return fail(E_PROVIDER);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail(errorMessage({ message: "AUTH_REQUIRED" }));
  try {
    const { label, charged } = await registerPaymentMethod(ctx.store.id, user.id, String(authKey), (await headers()).get("origin") ?? undefined);
    if (charged === "failed") return done(`${label}을(를) 등록했어요.`, "등록한 결제 수단으로 결제하지 못했어요. 다른 결제 수단으로 바꿔 주세요.");
    return done(charged === "paid" ? `${label}을(를) 등록하고 결제했어요.` : `${label}을(를) 등록했어요.`);
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "BUSINESS_INFO_REQUIRED") return fail(errorMessage({ message: code }));
    return fail(code === "METHOD_REJECTED" ? "결제 수단을 등록하지 못했어요. 다른 카드로 시도해 주세요." : E_SAVE);
  }
}

/** 읽기 전용·유예 중 결제 수단은 그대로 두고 다시 결제 */
export async function payNow(slug: string): Promise<BillingResult> {
  const ctx = await owner(slug);
  if (!ctx) return fail(errorMessage({ message: "OWNER_ONLY" }));
  if (!(await getProvider())) return fail(E_PROVIDER);
  try {
    const result = await chargeStore(ctx.store.id, (await headers()).get("origin") ?? undefined);
    if (result === "paid") return done("결제했어요.");
    return fail(result === "failed" ? "결제하지 못했어요. 결제 수단을 바꿔 주세요." : "결제할 수 있는 상태가 아니에요. 결제 수단을 먼저 등록해 주세요.");
  } catch {
    return fail(E_SAVE);
  }
}

async function passwordMatches(password: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email || !password) return false;
  return !(await supabase.auth.signInWithPassword({ email: user.email, password })).error;
}

export async function cancelSubscription(slug: string, password: string): Promise<BillingResult> {
  const ctx = await owner(slug);
  if (!ctx) return fail(errorMessage({ message: "OWNER_ONLY" }));
  if (!(await passwordMatches(String(password)))) return fail(E_PASSWORD);
  const { data, error } = await (await createClient()).rpc("cancel_subscription", { p_store: ctx.store.id });
  if (error) return fail(errorMessage(error));
  const closed = (data as { closed?: boolean } | null)?.closed;
  return done(closed ? "해지했어요. 90일 동안 보관한 뒤 삭제돼요." : "해지를 예약했어요. 현재 결제 기간이 끝나면 닫혀요.");
}

export async function resumeSubscription(slug: string): Promise<BillingResult> {
  const ctx = await owner(slug);
  if (!ctx) return fail(errorMessage({ message: "OWNER_ONLY" }));
  const { error } = await (await createClient()).rpc("resume_subscription", { p_store: ctx.store.id });
  return error ? fail(errorMessage(error)) : done("해지 예약을 취소했어요.");
}
