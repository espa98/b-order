// E-04 요금제·사용량 (대표, F-PLAN-02). 요금제 변경·결제·청구서는 R3.
import { PageTitle } from "@/components/backoffice/pages";
import { formatDay, Table } from "@/components/inventory/ui";
import { percent } from "@/lib/billing/limits";
import { storeUsage } from "@/lib/billing/usage";
import { E_PERM } from "@/lib/errors";
import { formatWon } from "@/lib/format";
import { unwrap } from "@/lib/stock/queries";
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
  const [{ usage, status, trialEndsAt, planName, price: monthly }, plans] = await Promise.all([
    storeUsage(store.id),
    supabase.rpc("public_plans").then(unwrap),
  ]);

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <PageTitle>요금제·사용량·결제</PageTitle>
      <section aria-label="현재 요금제" className="flex flex-col gap-1 rounded-xl border p-3">
        <h2 className="font-semibold">현재 요금제: {planName}</h2>
        <p className="text-sm">{statusText(status, trialEndsAt)}</p>
        <p className="text-sm text-muted-foreground">{price(monthly)}</p>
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
        <p className="text-sm text-muted-foreground">요금제 변경과 결제는 준비 중이에요.</p>
      </section>
    </div>
  );
}
