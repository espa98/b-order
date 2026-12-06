// E-04 요금제·사용량·결제 (대표, F-PLAN-02·03).
import { BusinessInfoForm, PaymentMethodButtons, PlanButton } from "@/components/billing/controls";
import { PageTitle } from "@/components/backoffice/pages";
import { formatDay, Table } from "@/components/inventory/ui";
import { formatBusinessNo } from "@/lib/billing/business";
import { percent } from "@/lib/billing/limits";
import { getProvider } from "@/lib/billing/provider";
import { pastDueText } from "@/lib/billing/state";
import { storeUsage } from "@/lib/billing/usage";
import { E_PERM } from "@/lib/errors";
import { formatWon } from "@/lib/format";
import { unwrap, unwrapOptional } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

const n = (value: number) => value.toLocaleString("ko-KR");
const price = (value: number) => (value > 0 ? `월 ${formatWon(value)}` : "가격 추후 안내");

function statusText(status: string, trialEndsAt: string | null) {
  if (status === "trial" && trialEndsAt) {
    const days = Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / 86_400_000);
    return days > 0 ? `체험 ${days}일 남음 (${formatDay(trialEndsAt)}까지)` : "체험 기간이 끝났어요";
  }
  if (status === "past_due") return "결제 실패(유예 중)";
  if (status === "closed") return "해지";
  if (status === "read_only") return "읽기 전용";
  return "사용 중";
}

function UsageBar({ label, used, max, note }: { label: string; used: number; max: number | null; note?: string }) {
  const value = percent(used, max);
  const over = max !== null && used >= max * 0.8;
  const text = `${n(used)} / ${max === null ? "무제한" : n(max)}`;
  return (
    <div className="flex flex-col gap-1">
      <p className="flex justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className={over ? "font-semibold text-destructive" : ""}>{text}</span>
      </p>
      <div role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-valuetext={text} className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={`h-full ${over ? "bg-red-600" : "bg-primary"}`} style={{ width: `${value}%` }} />
      </div>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

export default async function BillingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { store, role } = await requireStoreContext((await params).slug);
  if (role !== "owner") return <p role="alert">{E_PERM}</p>;
  const supabase = await createClient();
  const [{ usage, status, trialEndsAt, planId, planName, price: monthly }, plans, subscription, invoices, provider, business] = await Promise.all([
    storeUsage(store.id),
    supabase.rpc("public_plans").then(unwrap),
    supabase.from("subscriptions").select("status, current_period_end, grace_until, canceled_at, payment_method_label")
      .eq("store_id", store.id).maybeSingle().then(unwrapOptional),
    supabase.from("invoices").select("id, period, amount, status, paid_at, created_at")
      .eq("store_id", store.id).order("created_at", { ascending: false }).limit(24).then(unwrap),
    getProvider(),
    supabase.from("store_business_info").select("business_no, business_name, representative_name")
      .eq("store_id", store.id).maybeSingle().then(unwrapOptional),
  ]);
  const owes = status === "past_due" || status === "read_only";
  const invoiceStatus = { pending: "대기", paid: "결제 완료", failed: "결제 실패", refunded: "환불" } as const;

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <PageTitle>요금제·사용량·결제</PageTitle>
      <section aria-label="현재 요금제" className="flex flex-col gap-1 rounded-xl border p-3">
        <h2 className="font-semibold">현재 요금제: {planName}</h2>
        <p className="text-sm">{statusText(status, trialEndsAt)}</p>
        <p className="text-sm text-muted-foreground">{price(monthly)}</p>
        {status === "past_due" && <p role="status" className="text-sm text-orange-900">{pastDueText(subscription?.grace_until ?? null)}</p>}
        {status === "read_only" && <p role="status" className="text-sm text-red-900">읽기 전용이에요. 결제하면 바로 다시 쓸 수 있어요.</p>}
        {subscription?.current_period_end && status !== "trial" && (
          <p className="text-sm text-muted-foreground">{formatDay(subscription.current_period_end)}까지 이용</p>
        )}
        {subscription?.canceled_at && <p className="text-sm">해지가 예약돼 있어요. (내보내기·해지 화면에서 취소할 수 있어요)</p>}
      </section>

      <section aria-label="사용량" className="flex flex-col gap-3 rounded-xl border p-3">
        <h2 className="font-semibold">사용량</h2>
        <UsageBar label="계정 수" used={usage.members + usage.pendingInvites} max={usage.maxMembers}
          note={usage.pendingInvites ? `멤버 ${usage.members} + 대기 중 초대 ${usage.pendingInvites}` : undefined} />
        <UsageBar label="등록 도서" used={usage.books} max={usage.maxBooks} />
        <UsageBar label="이번 달 AI 사용" used={usage.aiPublic + usage.aiMember} max={usage.maxAi}
          note={`방문자 ${n(usage.aiPublic)} (한도의 70%까지) · 대표·직원 ${n(usage.aiMember)}`} />
        <p className="flex justify-between text-sm"><span>이번 달 예스24 호출</span><span>{n(usage.yes24)}</span></p>
        <p className="text-xs text-muted-foreground">한도를 넘어도 주문 등록·상태 변경·인도는 그대로 할 수 있어요.</p>
      </section>

      <section aria-label="요금제 비교" className="flex flex-col gap-2">
        <h2 className="font-semibold">요금제 비교</h2>
        <Table label="요금제 비교" head={["요금제", "가격", "계정", "도서", "월 AI"]}>
          {plans.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>{price(p.monthly_price)}</td>
              <td>{n(p.max_members)}</td>
              <td>{p.max_books === null ? "무제한" : n(p.max_books)}</td>
              <td>{n(p.max_ai_per_month)}</td>
            </tr>
          ))}
        </Table>
        {planId === "pilot" ? (
          <p className="text-sm text-muted-foreground">파일럿 서점은 무료예요. 요금제를 바꾸려면 문의해 주세요.</p>
        ) : plans.some((p) => p.monthly_price > 0) ? (
          <div className="flex flex-wrap gap-2">
            {plans.filter((p) => p.monthly_price > 0 && p.id !== planId).map((p) => (
              <PlanButton key={p.id} slug={store.slug} planId={p.id} planName={p.name} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">요금제 가격이 정해지면 여기서 바꾸고 결제할 수 있어요.</p>
        )}
      </section>

      <section aria-label="사업자 정보" className="flex flex-col gap-2 rounded-xl border p-3">
        <h2 className="font-semibold">사업자 정보</h2>
        <p className="text-sm text-muted-foreground">
          {business ? "결제 수단을 등록하고 유료로 전환할 수 있어요." : "유료로 전환하려면 먼저 저장해 주세요. 체험 중에는 입력하지 않아도 모든 기능을 쓸 수 있어요."}
        </p>
        <BusinessInfoForm
          key={business?.business_no ?? "empty"}
          slug={store.slug}
          saved={business ? { businessNo: formatBusinessNo(business.business_no), businessName: business.business_name, representativeName: business.representative_name } : null}
        />
      </section>

      <section aria-label="결제 수단" className="flex flex-col gap-2 rounded-xl border p-3">
        <h2 className="font-semibold">결제 수단</h2>
        <p className="text-sm">{subscription?.payment_method_label ?? "등록한 결제 수단이 없어요."}</p>
        <PaymentMethodButtons slug={store.slug} provider={provider?.id ?? null} owes={owes && !!subscription?.payment_method_label} businessReady={!!business} />
        {!business && <p role="status" className="text-sm text-orange-900">결제 수단을 등록하려면 위의 사업자 정보를 먼저 저장해 주세요.</p>}
        <p className="text-xs text-muted-foreground">체험이 끝나는 날 등록한 결제 수단으로 첫 결제가 돼요. 결제 수단이 없으면 결제 실패와 같이 처리돼요.</p>
      </section>

      <section aria-label="청구서" className="flex flex-col gap-2">
        <h2 className="font-semibold">청구서</h2>
        {invoices.length === 0 ? (
          <p className="text-sm text-muted-foreground">아직 청구서가 없어요.</p>
        ) : (
          <Table label="청구서" head={["월", "금액", "상태", "결제일"]}>
            {invoices.map((i) => (
              <tr key={i.id}>
                <td>{i.period}</td>
                <td>{formatWon(i.amount)}</td>
                <td>{invoiceStatus[i.status]}</td>
                <td>{i.paid_at ? formatDay(i.paid_at) : "-"}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </div>
  );
}
