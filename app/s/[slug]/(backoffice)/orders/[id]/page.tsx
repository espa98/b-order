// O-03 주문 상세
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookCode } from "@/components/book-code";
import { Chip } from "@/components/chip";
import { formatDateTime, linkClass } from "@/components/inventory/ui";
import { MaskedPhone } from "@/components/masked-phone";
import { OrderStatus } from "@/components/order-status";
import { AssigneeSelect, PurchaseEditor } from "@/components/orders/inline-editors";
import { OrderActions } from "@/components/orders/order-actions";
import { Button } from "@/components/ui/button";
import { formatWon } from "@/lib/format";
import { CHANNEL_LABELS, orderActions, PAYMENT_LABELS, STATUS_LABELS } from "@/lib/orders/labels";
import { pickupMessage } from "@/lib/orders/message";
import { listMembers } from "@/lib/orders/queries";
import type { StockLot } from "@/lib/stock/lots";
import { listSuppliers, lotsByBook, unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { memberNames } from "@/lib/store/member-names";
import { createClient } from "@/lib/supabase/server";

const cardClass = "flex flex-col gap-3 card p-3 md:p-4";

export default async function OrderDetailPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { store, role, writable } = await requireStoreContext(slug);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const base = `/s/${store.slug}`;
  const supabase = await createClient();

  const { data: order, error } = await supabase
    .from("orders")
    .select("*, customers(id, name, phone), order_items(id, book_id, quantity, unit_price, reserved_qty, supplier_id, purchase_ordered_at, expected_at, purchase_memo, books(book_code, title, variant_label))")
    .eq("store_id", store.id).eq("id", id).maybeSingle();
  if (error) throw new Error(`주문 조회 실패: ${error.message}`);
  if (!order) notFound();

  const [events, sale, members, suppliers, storeRow, names] = await Promise.all([
    supabase.from("order_events").select("id, from_status, to_status, note, created_at, actor_id")
      .eq("store_id", store.id).eq("order_id", id).order("created_at", { ascending: false }).then(unwrap),
    supabase.from("sales").select("id, amount, paid_amount, payment_method, sold_at, presale, returns(book_id, quantity, restock_qty, refund_amount, reason, created_at)")
      .eq("store_id", store.id).eq("order_id", id).maybeSingle(),
    listMembers(store.id),
    listSuppliers(store.id, { activeOnly: false }),
    supabase.from("stores").select("name, business_hours, pickup_hold_days, pickup_message_template").eq("id", store.id).single().then(unwrap),
    memberNames(store.id),
  ]);
  if (sale.error) throw new Error(`판매 조회 실패: ${sale.error.message}`);

  const items = [...order.order_items].sort((a, b) => (a.books?.book_code ?? "").localeCompare(b.books?.book_code ?? ""));
  const totalQty = items.reduce((sum, i) => sum + i.quantity, 0);
  const reservedQty = items.reduce((sum, i) => sum + i.reserved_qty, 0);
  const fullyReserved = items.every((i) => i.reserved_qty >= i.quantity);
  const open = ["received", "confirmed", "awaiting_stock", "ready"].includes(order.status);
  const returns = sale.data?.returns ?? [];
  // 한 번에 생긴 이력은 시각이 같다: 최신이 위, 등록(이전 상태 없음)은 맨 아래
  const timeline = [...events].sort(
    (a, b) => b.created_at.localeCompare(a.created_at) || Number(!a.from_status) - Number(!b.from_status),
  );
  // 매입율이 다른 재고가 있으면 완료할 때 고른다 (판매 전 주문만)
  const lotMap = open ? await lotsByBook(store.id, [...new Set(items.map((i) => i.book_id))]) : new Map<string, StockLot[]>();
  const saleLots = [...new Map(items.map((i) => [i.book_id, i])).values()].map((i) => ({
    bookId: i.book_id,
    bookCode: i.books?.book_code ?? "",
    title: i.books?.title ?? "",
    need: items.filter((x) => x.book_id === i.book_id).reduce((sum, x) => sum + x.quantity, 0),
    lots: lotMap.get(i.book_id) ?? [],
  }));
  const returnedQty = (bookId: string) => returns.filter((r) => r.book_id === bookId).reduce((sum, r) => sum + r.quantity, 0);
  const returnable = [...new Map(items.map((i) => [i.book_id, i])).values()].map((i) => ({
    bookId: i.book_id,
    bookCode: i.books?.book_code ?? "",
    title: i.books?.title ?? "",
    unitPrice: i.unit_price,
    remaining: items.filter((x) => x.book_id === i.book_id).reduce((sum, x) => sum + x.quantity, 0) - returnedQty(i.book_id),
  }));
  const refunded = returns.reduce((sum, r) => sum + r.refund_amount, 0);
  const overdue = order.status === "ready" && !!order.ready_at &&
    new Date(order.ready_at).getTime() + storeRow.pickup_hold_days * 86_400_000 < Date.now();

  const message = pickupMessage(storeRow.pickup_message_template, {
    customerName: order.customers?.name ?? "",
    titles: items.map((i) => i.books?.title ?? ""),
    quantity: totalQty,
    amount: order.total_amount,
    storeName: storeRow.name,
    businessHours: storeRow.business_hours,
    readyAt: order.ready_at,
    holdDays: storeRow.pickup_hold_days,
  });

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <Link href={`${base}/orders`} className={`${linkClass} w-fit text-sm`}>← 주문 목록</Link>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold">{order.order_no}</h1>
          <OrderStatus status={order.status} />
          {overdue && <Chip className="bg-danger text-danger-foreground">보관 초과</Chip>}
          {order.status === "completed" && returns.length > 0 && <Chip className="bg-notice text-notice-foreground">부분 반품</Chip>}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span>{formatDateTime(order.created_at)} 등록 · 경로 {CHANNEL_LABELS[order.channel]}</span>
          {writable && open ? (
            <AssigneeSelect slug={store.slug} orderId={order.id} members={members} value={order.assignee_id ?? ""} />
          ) : (
            <span>담당 {names.get(order.assignee_id ?? "") ?? "-"}</span>
          )}
        </div>
        {order.memo && <p className="text-sm whitespace-pre-wrap">메모: {order.memo}</p>}
        {order.cancel_reason && <p className="text-sm">취소 사유: {order.cancel_reason}</p>}
        <OrderActions
          slug={store.slug}
          orderId={order.id}
          status={order.status}
          actions={orderActions(order.status, { owner: role === "owner", writable })}
          fullyReserved={fullyReserved}
          reservedQty={reservedQty}
          total={order.total_amount}
          message={message}
          sale={sale.data ? { id: sale.data.id, refundable: sale.data.amount - refunded } : undefined}
          returnable={sale.data ? returnable : []}
          saleLots={saleLots}
        />
        {order.status === "awaiting_stock" && !fullyReserved && (
          <p role="status" className="rounded-lg bg-warn p-3 text-sm text-warn-foreground">
            {reservedQty}권은 예약됐고 {totalQty - reservedQty}권이 아직 부족해요. 전량 예약돼야 수령가능으로 바꿀 수 있어요.
          </p>
        )}
      </header>

      {order.customers && (
        <section aria-label="고객" className="flex flex-wrap items-center justify-between gap-2 card p-3">
          <div className="text-sm">
            <p className="font-medium">{order.customers.name}</p>
            {order.customers.phone && <MaskedPhone phone={order.customers.phone} full />}
          </div>
          <Button asChild variant="outline" className="min-h-11"><Link href={`${base}/customers/${order.customers.id}`}>고객 상세</Link></Button>
        </section>
      )}

      <section aria-label="품목" className={cardClass}>
        <h2 className="font-semibold">품목</h2>
        <ul className="flex flex-col divide-y">
          {items.map((item) => {
            const editable = writable && order.status === "awaiting_stock" && item.reserved_qty < item.quantity;
            const info = [
              suppliers.find((s) => s.id === item.supplier_id)?.name,
              item.purchase_ordered_at && `발주 ${item.purchase_ordered_at}`,
              item.expected_at && `예상 입고 ${item.expected_at}`,
              item.purchase_memo,
            ].filter(Boolean).join(" · ");
            return (
              <li key={item.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`${base}/books/${item.books?.book_code}`} className={linkClass}>
                      <BookCode code={item.books?.book_code ?? ""} variantLabel={item.books?.variant_label} />
                    </Link>
                    <p className="break-keep">{item.books?.title}</p>
                  </div>
                  <p className="flex flex-wrap items-center gap-3 text-sm">
                    <span>{item.quantity}권</span>
                    <span>{formatWon(item.unit_price)}</span>
                    {open && (
                      <Chip className={item.reserved_qty >= item.quantity ? "bg-ok text-ok-foreground" : "bg-warn text-warn-foreground"}>
                        예약 {item.reserved_qty}/{item.quantity}
                      </Chip>
                    )}
                    {returnedQty(item.book_id) > 0 && <Chip className="bg-notice text-notice-foreground">반품 {returnedQty(item.book_id)}권</Chip>}
                  </p>
                </div>
                {editable ? (
                  <PurchaseEditor
                    slug={store.slug}
                    itemId={item.id}
                    suppliers={suppliers.filter((s) => s.is_active || s.id === item.supplier_id)}
                    initial={{
                      supplierId: item.supplier_id ?? "",
                      orderedAt: item.purchase_ordered_at ?? "",
                      expectedAt: item.expected_at ?? "",
                      memo: item.purchase_memo ?? "",
                    }}
                  />
                ) : (
                  info && <p className="text-sm text-muted-foreground">{info}</p>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-right text-sm">합계 {totalQty}권 · <strong className="text-base">{formatWon(order.total_amount)}</strong></p>
      </section>

      {sale.data && (
        <section aria-label="결제" className={cardClass}>
          <h2 className="font-semibold">결제</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">결제 수단</dt><dd>{PAYMENT_LABELS[sale.data.payment_method]}</dd>
            <dt className="text-muted-foreground">받은 금액</dt><dd>{formatWon(sale.data.paid_amount ?? sale.data.amount)}</dd>
            <dt className="text-muted-foreground">판매일</dt><dd>{formatDateTime(sale.data.sold_at)}</dd>
            <dt className="text-muted-foreground">입고 전 판매</dt><dd>{sale.data.presale ? "예" : "아니요"}</dd>
            {refunded > 0 && (<><dt className="text-muted-foreground">환불</dt><dd>{formatWon(refunded)}</dd></>)}
          </dl>
        </section>
      )}

      <section aria-label="처리 이력" className={cardClass}>
        <h2 className="font-semibold">처리 이력</h2>
        <ol className="flex flex-col gap-3 border-l-2 pl-3">
          {timeline.map((e) => (
            <li key={e.id} className="text-sm">
              <p className="font-medium">
                {!e.from_status ? `주문 등록 (${CHANNEL_LABELS[order.channel]})`
                  : e.from_status === e.to_status ? e.note
                  : `상태 변경: ${e.to_status ? STATUS_LABELS[e.to_status] : ""}`}
              </p>
              <p className="text-muted-foreground">
                {formatDateTime(e.created_at)} · {names.get(e.actor_id) ?? "-"}
                {e.from_status && e.from_status !== e.to_status && e.note ? ` · ${e.note}` : ""}
              </p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
