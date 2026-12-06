// A-05 구독·청구 (F-ADM-04): 결제 상태별 서점, 청구 이력, 수동 연장·환불 기록
import Link from "next/link";
import { RefundButton, StoreActionButton } from "@/components/admin/forms";
import { PageTitle } from "@/components/backoffice/pages";
import { formatDay, linkClass, Table } from "@/components/inventory/ui";
import { requireAdmin } from "@/lib/admin/guard";
import { STORE_STATUS_LABELS } from "@/lib/admin/labels";
import { formatWon } from "@/lib/format";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

const INVOICE = { pending: "대기", paid: "결제 완료", failed: "결제 실패", refunded: "환불" } as const;

export default async function AdminBillingPage() {
  await requireAdmin();
  const supabase = await createClient();
  const [stores, invoices, settings] = await Promise.all([
    supabase.rpc("admin_billing_overview").then(unwrap),
    supabase.rpc("admin_invoices", { p_limit: 100 }).then(unwrap),
    supabase.from("platform_settings").select("billing_enabled").single().then(unwrap),
  ]);
  const attention = stores.filter((s) => s.store_status === "past_due" || s.store_status === "read_only");

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>구독·청구</PageTitle>
      <p className="text-sm">
        청구 시작: <strong>{settings.billing_enabled ? "켜짐" : "꺼짐"}</strong>
        <span className="text-muted-foreground"> · 켜고 끄는 곳은 <Link href="/admin/settings" className={linkClass}>플랫폼 설정</Link></span>
      </p>

      <section aria-label="결제 상태" className="flex flex-col gap-2">
        <h2 className="font-semibold">결제 상태 (유예·읽기 전용 {attention.length}곳)</h2>
        <Table label="서점별 결제 상태" head={["서점", "상태", "요금제", "구독", "이용 기간", "유예 종료", "결제 수단", "조치"]}>
          {stores.map((s) => (
            <tr key={s.store_id}>
              <td><Link href={`/admin/stores/${s.store_id}`} className={linkClass}>{s.name}</Link></td>
              <td>{STORE_STATUS_LABELS[s.store_status]}{s.canceled_at ? " · 해지 예약" : ""}</td>
              <td>{s.plan_name}</td>
              <td>{s.sub_status ?? "-"}</td>
              <td>{s.current_period_end ? `${formatDay(s.current_period_end)}까지` : "-"}</td>
              <td>{s.grace_until ? formatDay(s.grace_until) : "-"}</td>
              <td>{s.payment_method_label ?? "-"}</td>
              <td>{["active", "past_due", "read_only"].includes(s.store_status) && <StoreActionButton storeId={s.store_id} kind="billing" />}</td>
            </tr>
          ))}
        </Table>
      </section>

      <section aria-label="청구 이력" className="flex flex-col gap-2">
        <h2 className="font-semibold">청구 이력 (최근 100건)</h2>
        {invoices.length === 0 ? <p className="text-sm text-muted-foreground">청구 이력이 없어요.</p> : (
          <Table label="청구 이력" head={["일시", "서점", "월", "금액", "상태", "오류 코드", "기록"]}>
            {invoices.map((i) => (
              <tr key={i.id}>
                <td>{formatDay(i.created_at)}</td>
                <td>{i.store_name}</td>
                <td>{i.period}</td>
                <td>{formatWon(i.amount)}</td>
                <td>{INVOICE[i.status]}</td>
                <td>{i.failure_code ?? "-"}</td>
                <td>{i.status === "paid" && <RefundButton invoiceId={i.id} />}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </div>
  );
}
