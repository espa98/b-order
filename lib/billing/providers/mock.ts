import { createHmac, timingSafeEqual } from "node:crypto";
import type { BillingProvider, PaymentEvent } from "../provider";

// 돈이 오가지 않는 테스트 결제사. 인증 값(authKey)으로 결과를 정한다:
//   "ok-..."    → 빌링키 발급, 결제 성공
//   "fail-..."  → 빌링키 발급, 결제는 항상 실패(카드 한도 초과)
// 웹훅은 BILLING_WEBHOOK_SECRET으로 만든 HMAC-SHA256(헥사)을 x-mock-signature 헤더로 받는다.

const secret = () => process.env.BILLING_WEBHOOK_SECRET ?? "";

export const mockSign = (body: string, key = secret()) => createHmac("sha256", key).update(body).digest("hex");

export function mockVerify(body: string, signature: string | null, key = secret()) {
  if (!key || !signature) return false;
  const expected = Buffer.from(mockSign(body, key));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const mockProvider: BillingProvider = {
  id: "mock",

  async issueBillingKey({ customerKey, authKey }) {
    if (!/^(ok|fail)-[A-Za-z0-9]{1,40}$/.test(authKey)) throw new Error("INVALID_AUTH_KEY");
    const good = authKey.startsWith("ok-");
    return { billingKey: `mock_${good ? "ok" : "fail"}_${customerKey}`, label: good ? "테스트 카드 ****4242" : "테스트 카드(결제 실패) ****0002" };
  },

  async charge({ billingKey, orderId }) {
    const paymentId = `mock_pay_${orderId}`;
    return billingKey.startsWith("mock_ok_") ? { ok: true, paymentId } : { ok: false, paymentId, code: "CARD_LIMIT_EXCEEDED" };
  },

  parseWebhook(rawBody, headers) {
    if (!mockVerify(rawBody, headers.get("x-mock-signature"))) return null;
    try {
      const e = JSON.parse(rawBody) as Partial<PaymentEvent> & { paidAt?: string };
      if (typeof e.customerKey !== "string" || typeof e.paymentId !== "string" || typeof e.amount !== "number"
          || (e.status !== "paid" && e.status !== "failed")) return null;
      return {
        customerKey: e.customerKey, paymentId: e.paymentId, amount: e.amount, status: e.status,
        failureCode: typeof e.failureCode === "string" ? e.failureCode : undefined,
        paidAt: e.paidAt ? new Date(e.paidAt) : undefined,
      };
    } catch {
      return null;
    }
  },
};
