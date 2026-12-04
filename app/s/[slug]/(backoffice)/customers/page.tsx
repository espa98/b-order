// C-01 고객 목록
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { formatDay, linkClass, Table } from "@/components/inventory/ui";
import { NewCustomerButton } from "@/components/orders/customer-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon, maskPhone } from "@/lib/format";
import { customerFilter } from "@/lib/orders/queries";
import { unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

const PAGE_SIZE = 50;

export default async function CustomersPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const { store, writable } = await requireStoreContext((await params).slug);
  const search = await searchParams;
  const q = (search.q ?? "").trim().slice(0, 50);
  const page = Math.max(Math.trunc(Number(search.page)) || 1, 1);
  const base = `/s/${store.slug}`;
  const supabase = await createClient();

  let request = supabase.from("customers")
    .select("id, name, phone, total_orders, total_amount, last_order_at", { count: "exact" })
    .eq("store_id", store.id).is("merged_into", null);
  if (q) request = request.or(customerFilter(q));
  const { data: customers, count, error } = await request.order("name").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error(`고객 조회 실패: ${error.message}`);
  const { genres } = await supabase.from("stores").select("genres").eq("id", store.id).single().then(unwrap);
  const lastPage = Math.max(Math.ceil((count ?? 0) / PAGE_SIZE), 1);
  const href = (p: number) => `${base}/customers?${new URLSearchParams({ q, page: String(p) })}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTitle>고객 목록</PageTitle>
        {writable && <NewCustomerButton slug={store.slug} genres={genres} />}
      </div>
      <form action={`${base}/customers`} role="search" className="flex gap-2">
        <label htmlFor="customers-q" className="sr-only">이름·연락처 뒤 4자리 검색</label>
        <Input key={q} id="customers-q" name="q" type="search" defaultValue={q} placeholder="이름·연락처 뒤 4자리" />
        <Button type="submit" className="min-h-11">검색</Button>
      </form>
      <p className="text-sm text-muted-foreground">{(count ?? 0).toLocaleString("ko-KR")}명</p>
      {customers.length === 0 ? (
        <EmptyState message={q ? "일치하는 고객이 없어요" : "아직 고객이 없어요"} action={writable && <NewCustomerButton slug={store.slug} genres={genres} />} />
      ) : (
        <Table label="고객 목록" head={["이름", "연락처", "누적 주문", "누적 금액", "최근 주문일"]}>
          {customers.map((c) => (
            <tr key={c.id}>
              <td><Link href={`${base}/customers/${c.id}`} className={linkClass}>{c.name}</Link></td>
              <td>{c.phone ? maskPhone(c.phone) : "-"}</td>
              <td className="text-right">{c.total_orders}</td>
              <td className="text-right">{formatWon(c.total_amount)}</td>
              <td>{c.last_order_at ? formatDay(c.last_order_at) : "-"}</td>
            </tr>
          ))}
        </Table>
      )}
      {lastPage > 1 && (
        <nav aria-label="페이지" className="flex items-center justify-center gap-4">
          {page > 1 && <Link href={href(page - 1)} className={linkClass}>이전</Link>}
          <span className="text-sm">{page} / {lastPage}</span>
          {page < lastPage && <Link href={href(page + 1)} className={linkClass}>다음</Link>}
        </nav>
      )}
    </div>
  );
}
