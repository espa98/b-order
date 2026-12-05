// A-09 고객 상세 (C-02)
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageTitle } from "@/components/backoffice/pages";
import { formatDay, Table } from "@/components/inventory/ui";
import { SupportDenied } from "@/components/support/denied";
import { openSupport } from "@/lib/admin/support";
import { formatWon } from "@/lib/format";
import { STATUS_LABELS } from "@/lib/orders/labels";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

export default async function SupportCustomerPage({ params }: { params: Promise<{ storeId: string; id: string }> }) {
  const { storeId, id } = await params;
  if (!(await openSupport(storeId, "고객 상세"))) return <SupportDenied />;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data: customer, error } = await supabase.from("customers")
    .select("name, phone, email, memo, marketing_opt_in").eq("store_id", storeId).eq("id", id).maybeSingle();
  if (error) throw new Error(`고객 조회 실패: ${error.message}`);
  if (!customer) notFound();
  const orders = await supabase.from("orders").select("id, order_no, status, total_amount, created_at")
    .eq("store_id", storeId).eq("customer_id", id).order("created_at", { ascending: false }).limit(100).then(unwrap);
  return (
    <div className="flex flex-col gap-3">
      <PageTitle>{customer.name}</PageTitle>
      <p className="text-sm">연락처 {customer.phone ?? "-"} · 이메일 {String(customer.email ?? "-")}</p>
      <p className="text-sm">마케팅 수신 {customer.marketing_opt_in ? "동의" : "미동의"}</p>
      {customer.memo && <p className="text-sm break-words">메모: {customer.memo}</p>}
      <Table label="주문 이력" head={["주문번호", "상태", "금액", "등록일"]}>
        {orders.map((o) => (
          <tr key={o.id}>
            <td>{o.order_no}</td>
            <td>{STATUS_LABELS[o.status]}</td>
            <td>{formatWon(o.total_amount)}</td>
            <td>{formatDay(o.created_at)}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
