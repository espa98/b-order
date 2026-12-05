// A-09 고객 목록 (C-01). 연락처는 목록에서 가린다.
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { formatDay, linkClass, Table } from "@/components/inventory/ui";
import { SupportDenied } from "@/components/support/denied";
import { Pager } from "@/components/support/pager";
import { openSupport, pageNumber, pageRange } from "@/lib/admin/support";
import { formatWon, maskPhone } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export default async function SupportCustomersPage({ params, searchParams }: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { storeId } = await params;
  if (!(await openSupport(storeId, "고객 목록"))) return <SupportDenied />;
  const page = pageNumber((await searchParams).page);
  const base = `/admin/support/${storeId}/customers`;
  const supabase = await createClient();
  const { data, count, error } = await supabase.from("customers")
    .select("id, name, phone, total_orders, total_amount, last_order_at", { count: "exact" })
    .eq("store_id", storeId).is("merged_into", null).order("name").order("id").range(...pageRange(page));
  if (error) throw new Error(`고객 조회 실패: ${error.message}`);
  return (
    <div className="flex flex-col gap-3">
      <PageTitle>고객</PageTitle>
      {data.length === 0 ? <EmptyState message="고객이 없어요" /> : (
        <Table label="고객 목록" head={["이름", "연락처", "주문", "누적 금액", "마지막 주문"]}>
          {data.map((c) => (
            <tr key={c.id}>
              <td><Link href={`${base}/${c.id}`} prefetch={false} className={linkClass}>{c.name}</Link></td>
              <td>{c.phone ? maskPhone(c.phone) : "-"}</td>
              <td>{c.total_orders}</td>
              <td>{formatWon(c.total_amount)}</td>
              <td>{c.last_order_at ? formatDay(c.last_order_at) : "-"}</td>
            </tr>
          ))}
        </Table>
      )}
      <Pager base={base} page={page} count={count} />
    </div>
  );
}
