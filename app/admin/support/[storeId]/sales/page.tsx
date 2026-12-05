// A-09 판매 (R-01)
import { PageTitle } from "@/components/backoffice/pages";
import { formatDateTime, seoulToday, Table } from "@/components/inventory/ui";
import { SupportDenied } from "@/components/support/denied";
import { openSupport } from "@/lib/admin/support";
import { formatWon } from "@/lib/format";
import { PAYMENT_LABELS } from "@/lib/orders/labels";
import { periodRange } from "@/lib/sales/period";
import { salesSummary } from "@/lib/sales/report";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

export default async function SupportSalesPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  if (!(await openSupport(storeId, "판매"))) return <SupportDenied />;
  const supabase = await createClient();
  const month = periodRange({ period: "month" }, seoulToday());
  const [summary, sales] = await Promise.all([
    salesSummary(storeId, month.from, month.to),
    supabase.from("sales").select("id, amount, payment_method, sold_at, orders(order_no)")
      .eq("store_id", storeId).order("sold_at", { ascending: false }).limit(50).then(unwrap),
  ]);
  return (
    <div className="flex flex-col gap-3">
      <PageTitle>판매</PageTitle>
      <p className="text-sm">이번 달: 판매 {summary.sale_count}건 · {summary.qty}권 · 매출 {formatWon(summary.sales_amount)} · 환불 {formatWon(summary.refund_amount)} · 순매출 {formatWon(summary.net_amount)}</p>
      <Table label="최근 판매" head={["시각", "주문번호", "금액", "결제"]}>
        {sales.map((s) => (
          <tr key={s.id}><td>{formatDateTime(s.sold_at)}</td><td>{s.orders?.order_no}</td><td>{formatWon(s.amount)}</td><td>{PAYMENT_LABELS[s.payment_method]}</td></tr>
        ))}
      </Table>
    </div>
  );
}
