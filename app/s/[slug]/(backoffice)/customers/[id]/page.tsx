// C-02 고객 상세·수정
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { formatDateTime, formatDay, linkClass, Table } from "@/components/inventory/ui";
import { MaskedPhone } from "@/components/masked-phone";
import { OrderStatus } from "@/components/order-status";
import { EditCustomer, MergeButton } from "@/components/orders/customer-detail";
import { AddBookWatch, NotifiedButton } from "@/components/orders/watches";
import { formatWon, maskPhone } from "@/lib/format";
import { unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

const cardClass = "flex flex-col gap-3 rounded-xl border p-3 md:p-4";

export default async function CustomerDetailPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { store, role, writable } = await requireStoreContext(slug);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const base = `/s/${store.slug}`;
  const supabase = await createClient();

  const { data: customer, error } = await supabase.from("customers").select("*").eq("store_id", store.id).eq("id", id).maybeSingle();
  if (error) throw new Error(`고객 조회 실패: ${error.message}`);
  if (!customer) notFound();
  // 병합된 고객은 남긴 고객으로
  if (customer.merged_into) redirect(`${base}/customers/${customer.merged_into}`);

  const [orders, watches, storeRow] = await Promise.all([
    supabase.from("orders").select("id, order_no, created_at, status, total_amount")
      .eq("store_id", store.id).eq("customer_id", id).order("created_at", { ascending: false }).limit(100).then(unwrap),
    supabase.from("restock_watches").select("id, created_at, books(book_code, title)")
      .eq("store_id", store.id).eq("customer_id", id).is("notified_at", null).order("created_at").then(unwrap),
    supabase.from("stores").select("genres").eq("id", store.id).single().then(unwrap),
  ]);
  const genres = [...new Set([...storeRow.genres, ...customer.favorite_genres])];

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Link href={`${base}/customers`} className={`${linkClass} w-fit text-sm`}>← 고객 목록</Link>
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">{customer.name}</h1>
        {customer.phone && <MaskedPhone phone={customer.phone} full />}
        <p className="text-sm text-muted-foreground">
          누적 주문 {customer.total_orders}건 · {formatWon(customer.total_amount)}
          {customer.last_order_at && ` · 최근 ${formatDay(customer.last_order_at)}`}
        </p>
        <p className="text-sm">
          마케팅 연락: {customer.marketing_opt_in && customer.marketing_opt_in_at
            ? `동의 (${formatDateTime(customer.marketing_opt_in_at)})`
            : "동의 안 함"}
        </p>
        {role === "owner" && writable && (
          <MergeButton slug={store.slug} current={{ id: customer.id, name: customer.name, phone: customer.phone ? maskPhone(customer.phone) : "" }} />
        )}
      </header>

      <section aria-label="주문 이력" className={cardClass}>
        <h2 className="font-semibold">주문 이력</h2>
        {orders.length === 0 ? (
          <EmptyState message="아직 주문이 없어요" />
        ) : (
          <Table label="주문 이력" head={["주문번호", "등록일", "상태", "금액"]}>
            {orders.map((o) => (
              <tr key={o.id}>
                <td><Link href={`${base}/orders/${o.id}`} className={`${linkClass} font-mono`}>{o.order_no}</Link></td>
                <td>{formatDay(o.created_at)}</td>
                <td><OrderStatus status={o.status} /></td>
                <td className="text-right">{formatWon(o.total_amount)}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      <section aria-label="입고 안내 대상 도서" className={cardClass}>
        <h2 className="font-semibold">입고 안내 대상 도서</h2>
        {writable && <AddBookWatch slug={store.slug} customerId={customer.id} />}
        {watches.length === 0 ? (
          <p className="text-sm text-muted-foreground">기다리는 책이 없어요.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {watches.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <Link href={`${base}/books/${w.books?.book_code}`} className={linkClass}>{w.books?.book_code} {w.books?.title}</Link>
                {writable && <NotifiedButton slug={store.slug} watchId={w.id} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="기본 정보" className={cardClass}>
        <h2 className="font-semibold">기본 정보</h2>
        {writable ? (
          <EditCustomer
            key={customer.updated_at}
            slug={store.slug}
            customerId={customer.id}
            genres={genres}
            values={{
              name: customer.name,
              phone: customer.phone ?? "",
              email: String(customer.email ?? ""),
              favorite_genres: customer.favorite_genres,
              memo: customer.memo ?? "",
              marketing_opt_in: customer.marketing_opt_in,
            }}
          />
        ) : (
          <p className="text-sm whitespace-pre-wrap">{customer.memo ?? "메모가 없어요."}</p>
        )}
      </section>
    </div>
  );
}
