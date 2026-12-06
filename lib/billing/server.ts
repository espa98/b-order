import "server-only";

// 결제 서버 로직. service role을 쓴다(AGENTS.md 규칙 3): 빌링키(billing_secrets)와 결제 결과 기록 함수는 service_role 전용.
// 호출하는 쪽이 먼저 대표 확인(서버 액션)이나 서명 검증(웹훅)·CRON_SECRET(작업)을 마쳐야 한다.
import { errorCode } from "@/lib/external-errors";
import { sendMail } from "@/lib/mail";
import { LOGO_BUCKET } from "@/lib/store/logo";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProvider, type PaymentEvent } from "./provider";
import { pastDueText } from "./state";

type Applied = { result: "applied" | "duplicate" | "unknown_customer"; store_id?: string; store_name?: string;
  owner_email?: string | null; paid?: boolean; grace_until?: string | null };

/** 결제 오류는 서비스와 오류 코드만 남긴다(A-08). 카드·서점 정보는 남기지 않는다. */
async function logError(error: unknown) {
  try {
    await createAdminClient().rpc("billing_log_error", { p_detail: errorCode(error) });
  } catch {
    console.error("결제 오류 기록 실패");
  }
}

async function notifyFailure(applied: Applied, origin?: string) {
  if (applied.result !== "applied" || applied.paid || !applied.owner_email) return;
  await sendMail(
    applied.owner_email,
    `[B-ORDER] ${applied.store_name} 결제에 실패했어요`,
    `${pastDueText(applied.grace_until ?? null)}\n\n유예 기간 동안은 그대로 쓸 수 있어요. 요금제·결제 화면에서 결제 수단을 바꿔 주세요.${origin ? `\n${origin}` : ""}\n`,
  );
}

/** 웹훅·즉시 결제가 같은 길로 결과를 반영한다. 같은 결제 ID는 DB가 한 번만 센다. */
export async function applyPayment(event: PaymentEvent, origin?: string) {
  const { data, error } = await createAdminClient().rpc("billing_record_payment", {
    p_customer_key: event.customerKey, p_payment_id: event.paymentId, p_amount: event.amount, p_status: event.status,
    p_failure_code: event.failureCode, p_paid_at: event.paidAt?.toISOString(),
  });
  if (error) {
    await logError(error);
    throw new Error("결제 결과 반영 실패");
  }
  const applied = data as unknown as Applied;
  await notifyFailure(applied, origin);
  return applied;
}

type Context = {
  customer_key: string; plan_name: string; amount: number; sub_status: string; store_status: string;
  canceled_at: string | null; current_period_end: string | null; grace_until: string | null; billing_key: string | null;
  has_business_info: boolean;
};

async function context(storeId: string) {
  const { data, error } = await createAdminClient().rpc("billing_context", { p_store: storeId });
  if (error) throw new Error(`구독 확인 실패: ${error.message}`);
  return data as unknown as Context;
}

const seoulDay = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

/** 저장된 결제 수단으로 지금 한 번 결제한다. 결제 수단이 없거나 요금제 가격이 없으면 false. */
export async function chargeStore(storeId: string, origin?: string): Promise<"paid" | "failed" | "skipped"> {
  const provider = await getProvider();
  const ctx = await context(storeId);
  if (!provider || !ctx.billing_key || ctx.amount <= 0 || ctx.canceled_at) return "skipped";
  const admin = createAdminClient();
  await admin.rpc("billing_mark_attempt", { p_store: storeId });
  const cycle = (ctx.current_period_end ?? "none").slice(0, 10);
  let result;
  try {
    result = await provider.charge({
      billingKey: ctx.billing_key, customerKey: ctx.customer_key, amount: ctx.amount,
      orderId: `${ctx.customer_key}_${cycle}_${seoulDay()}`, orderName: `B-ORDER ${ctx.plan_name} 월 구독`,
    });
  } catch (error) {
    // 결제사에 닿지 못한 것은 결제 실패로 세지 않는다(다음 시도에서 다시 한다)
    await logError(error);
    return "skipped";
  }
  await applyPayment({
    customerKey: ctx.customer_key, paymentId: result.paymentId, amount: ctx.amount,
    status: result.ok ? "paid" : "failed", failureCode: result.ok ? undefined : result.code,
  }, origin);
  return result.ok ? "paid" : "failed";
}

/** 결제 수단 등록·교체. 못 낸 결제가 있으면(유예·읽기 전용) 바로 다시 결제한다. */
export async function registerPaymentMethod(storeId: string, actorId: string, authKey: string, origin?: string) {
  const provider = await getProvider();
  if (!provider) throw new Error("PROVIDER_UNAVAILABLE");
  const ctx = await context(storeId);
  // 유료 전환 조건(Q-05). 결제사에 빌링키를 요청하기 전에 확인한다.
  if (!ctx.has_business_info) throw new Error("BUSINESS_INFO_REQUIRED");
  let issued;
  try {
    issued = await provider.issueBillingKey({ customerKey: ctx.customer_key, authKey });
  } catch (error) {
    await logError(error);
    throw new Error("METHOD_REJECTED");
  }
  const { error } = await createAdminClient().rpc("billing_save_payment_method", {
    p_store: storeId, p_provider: provider.id, p_billing_key: issued.billingKey, p_label: issued.label, p_actor: actorId,
  });
  if (error) throw new Error(error.message === "BUSINESS_INFO_REQUIRED" ? error.message : `결제 수단 저장 실패: ${error.message}`);
  const owes = ["past_due"].includes(ctx.sub_status) || ctx.store_status === "read_only";
  return { label: issued.label, charged: owes ? await chargeStore(storeId, origin) : null };
}

/** 정기 결제 작업: 대상 서점마다 한 번씩. 한 서점의 오류가 다른 서점을 막지 않는다. */
export async function chargeDueStores(origin?: string) {
  const { data, error } = await createAdminClient().rpc("billing_charge_candidates");
  if (error) throw new Error(`결제 대상 조회 실패: ${error.message}`);
  const counts = { paid: 0, failed: 0, skipped: 0 };
  for (const row of data ?? []) {
    try {
      counts[await chargeStore(row.store_id, origin)] += 1;
    } catch (e) {
      counts.skipped += 1;
      await logError(e);
    }
  }
  return counts;
}

/** 해지 90일이 지난 서점: 로고 파일을 지우고 DB 데이터를 지운다. 1년 지난 감사 로그도 정리한다. */
export async function purgeClosedStores() {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("billing_purge_candidates");
  if (error) throw new Error(`삭제 대상 조회 실패: ${error.message}`);
  let purged = 0;
  for (const row of data ?? []) {
    try {
      if (row.logo_path) await admin.storage.from(LOGO_BUCKET).remove([row.logo_path]);
      const { error: failed } = await admin.rpc("purge_closed_store", { p_store: row.store_id });
      if (failed) throw failed;
      purged += 1;
    } catch (e) {
      await logError(e);
    }
  }
  const { data: audits } = await admin.rpc("billing_purge_old_audit");
  return { purged, audits: audits ?? 0 };
}
