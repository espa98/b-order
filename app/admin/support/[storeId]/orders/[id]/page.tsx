// A-09 주문 상세 (O-03)
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageTitle } from "@/components/backoffice/pages";
import { formatDateTime, Table } from "@/components/inventory/ui";
import { SupportDenied } from "@/components/support/denied";
import { openSupport } from "@/lib/admin/support";
import { formatWon, maskPhone } from "@/lib/format";
import { CHANNEL_LABELS, PAYMENT_LABELS, STATUS_LABELS } from "@/lib/orders/labels";
import { unwrap } from "@/lib/stock/queries";
import { memberNames } from "@/lib/store/member-names";
import { createClient } from "@/lib/supabase/server";

export default async function SupportOrderPage({ params }: { params: Promise<{ storeId: string; id: string }> }) {
  const { storeId, id } = await params;
  if (!(await openSupport(storeId, "주문 상세"))) return <SupportDenied />;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data: order, error } = await supabase.from("orders")
    .select("order_no, status, channel, total_amount, memo, created_at, customers(name, phone), order_items(id, quantity, unit_price, reserved_qty, books(book_code, title))")
    .eq("store_id", storeId).eq("id", id).maybeSingle();
  if (error) throw new Error(`주문 조회 실패: ${error.message}`);
  if (!order) notFound();
  const [events, sale, names] = await Promise.all([
    supabase.from("order_events").select("id, to_status, note, actor_id, created_at").eq("store_id", storeId).eq("order_id", id)
      .order("created_at").then(unwrap),
    supabase.from("sales").select("amount, payment_method, sold_at").eq("store_id", storeId).eq("order_id", id).maybeSingle(),
    memberNames(storeId),
  ]);
  return (
    <div className="flex flex-col gap-3">
      <PageTitle>{order.order_no}</PageTitle>
      <p className="text-sm">{STATUS_LABELS[order.status]} · {CHANNEL_LABELS[order.channel]} · {formatDateTime(order.created_at)}</p>
      <p className="text-sm">손님: {order.customers?.name} {order.customers?.phone ? maskPhone(order.customers.phone) : ""}</p>
      {order.memo && <p className="text-sm break-words">메모: {order.memo}</p>}
      <Table label="주문 품목" head={["도서 코드", "제목", "수량", "예약", "단가"]}>
        {order.order_items.map((item) => (
          <tr key={item.id}>
            <td>{item.books?.book_code}</td>
            <td>{item.books?.title}</td>
            <td>{item.quantity}</td>
            <td>{item.reserved_qty}</td>
            <td>{formatWon(item.unit_price)}</td>
          </tr>
        ))}
      </Table>
      <p className="text-sm font-semibold">합계 {formatWon(order.total_amount)}</p>
      {sale.data && <p className="text-sm">판매 {formatWon(sale.data.amount)} · {PAYMENT_LABELS[sale.data.payment_method]} · {formatDateTime(sale.data.sold_at)}</p>}
      <Table label="처리 이력" head={["시각", "상태", "내용", "처리자"]}>
        {events.map((e) => (
          <tr key={e.id}>
            <td>{formatDateTime(e.created_at)}</td>
            <td>{e.to_status ? STATUS_LABELS[e.to_status] : "-"}</td>
            <td>{e.note ?? ""}</td>
            <td>{names.get(e.actor_id) ?? "-"}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
