// A-09 주문 목록 (O-01)
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { formatDay, linkClass, Table } from "@/components/inventory/ui";
import { SupportDenied } from "@/components/support/denied";
import { Pager } from "@/components/support/pager";
import { openSupport, pageNumber, pageRange } from "@/lib/admin/support";
import { formatWon, maskPhone } from "@/lib/format";
import { STATUS_LABELS } from "@/lib/orders/labels";
import { createClient } from "@/lib/supabase/server";

export default async function SupportOrdersPage({ params, searchParams }: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { storeId } = await params;
  if (!(await openSupport(storeId, "주문 목록"))) return <SupportDenied />;
  const page = pageNumber((await searchParams).page);
  const base = `/admin/support/${storeId}/orders`;
  const supabase = await createClient();
  const { data, count, error } = await supabase.from("orders")
    .select("id, order_no, status, total_amount, created_at, customers(name, phone)", { count: "exact" })
    .eq("store_id", storeId).order("created_at", { ascending: false }).order("id").range(...pageRange(page));
  if (error) throw new Error(`주문 조회 실패: ${error.message}`);
  return (
    <div className="flex flex-col gap-3">
      <PageTitle>주문</PageTitle>
      {data.length === 0 ? <EmptyState message="주문이 없어요" /> : (
        <Table label="주문 목록" head={["주문번호", "상태", "손님", "연락처", "금액", "등록일"]}>
          {data.map((o) => (
            <tr key={o.id}>
              <td><Link href={`${base}/${o.id}`} prefetch={false} className={linkClass}>{o.order_no}</Link></td>
              <td>{STATUS_LABELS[o.status]}</td>
              <td>{o.customers?.name}</td>
              <td>{o.customers?.phone ? maskPhone(o.customers.phone) : "-"}</td>
              <td>{formatWon(o.total_amount)}</td>
              <td>{formatDay(o.created_at)}</td>
            </tr>
          ))}
        </Table>
      )}
      <Pager base={base} page={page} count={count} />
    </div>
  );
}
