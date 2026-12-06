// 결제사 어댑터 인터페이스. 결제사(Q-04)가 정해지면 이 인터페이스를 구현한 파일 하나를 providers/에 추가하고
// getProvider()에 연결한다. 나머지(DB 상태 흐름·화면·웹훅 라우트)는 결제사 이름을 모른다.

export type ChargeResult =
  | { ok: true; paymentId: string }
  | { ok: false; paymentId: string; code: string };

/** 웹훅이 알려 주는 결제 결과. 서점은 결제사에 등록한 고객 키로 찾는다. */
export type PaymentEvent = {
  customerKey: string;
  paymentId: string;
  amount: number;
  status: "paid" | "failed";
  failureCode?: string;
  paidAt?: Date;
};

export interface BillingProvider {
  readonly id: string;
  /** 결제 수단 등록: 결제사 화면에서 받은 인증 값으로 빌링키를 발급한다. */
  issueBillingKey(input: { customerKey: string; authKey: string }): Promise<{ billingKey: string; label: string }>;
  /** 정기 결제 한 건. orderId는 같은 청구에 대해 항상 같아야 한다(중복 청구 방지). */
  charge(input: {
    billingKey: string; customerKey: string; amount: number; orderId: string; orderName: string;
  }): Promise<ChargeResult>;
  /** 서명을 검증하고 이벤트로 바꾼다. 서명이 틀리면 null, 결제와 무관한 이벤트도 null. */
  parseWebhook(rawBody: string, headers: Headers): PaymentEvent | null;
}

/**
 * BILLING_PROVIDER 환경 변수로 고른다. 비어 있으면 null(결제 준비 중).
 * 'mock'은 실제 돈이 오가지 않는 개발·테스트용이라 운영(production)에서는 쓸 수 없다.
 */
export async function getProvider(): Promise<BillingProvider | null> {
  const name = process.env.BILLING_PROVIDER;
  if (!name) return null;
  if (name === "mock") {
    if (process.env.NODE_ENV === "production" && process.env.BILLING_ALLOW_MOCK !== "1") return null;
    return (await import("./providers/mock")).mockProvider;
  }
  // 토스페이먼츠·포트원은 Q-04 확정 후 구현한다
  return null;
}
