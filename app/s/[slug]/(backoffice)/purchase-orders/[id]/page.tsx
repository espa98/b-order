// K-16 발주서 상세
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/backoffice/pages";
import { Chip } from "@/components/chip";
import { linkClass, Table } from "@/components/inventory/ui";
import { CancelPoButton, ConfirmPoButton } from "@/components/purchase/po-actions";
import { Button } from "@/components/ui/button";
import { formatWon } from "@/lib/format";
import { PO_STATUS_LABELS, PRINTABLE } from "@/lib/purchase/labels";
import { getPurchaseOrder, issuerInfo } from "@/lib/purchase/queries";
import { requireStoreContext } from "@/lib/store/context";
import { memberNames } from "@/lib/store/member-names";

export default async function PurchaseOrderPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { store, role, writable } = await requireStoreContext(slug);
  const order = await getPurchaseOrder(store.id, id);
  if (!order) notFound();
  const [issuer, names] = await Promise.all([issuerInfo(store.id), memberNames(store.id)]);
  const base = `/s/${store.slug}`;
  const items = order.purchase_order_items;
  const quantity = items.reduce((sum, i) => sum + i.qty, 0);
  const amount = items.reduce((sum, i) => sum + i.qty * (i.list_price ?? 0), 0);
  const supplier = order.suppliers;
  const pdf = `${base}/purchase-orders/${order.id}/pdf`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <PageTitle>발주서 {order.po_no}</PageTitle>
        <Chip className="border">{PO_STATUS_LABELS[order.status]}</Chip>
      </div>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {[
          ["매입처", supplier?.name], ["담당자", supplier?.contact], ["전화", supplier?.phone], ["팩스", supplier?.fax],
          ["발주일", order.ordered_at], ["입고 희망일", order.expected_at], ["작성자", names.get(order.created_by)],
          ["요청 메모", order.memo],
        ].map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words">{value || "-"}</dd>
          </div>
        ))}
      </dl>
      {order.status === "canceled" && <p role="status" className="text-sm text-destructive">취소한 발주서예요. 사유: {order.cancel_reason}</p>}
      {order.status !== "canceled" && !supplier?.fax && (
        <p role="alert" className="text-sm text-destructive">
          팩스 번호가 없어요. <Link href={`${base}/suppliers`} className={linkClass}>매입처 정보에 넣어 주세요.</Link>
        </p>
      )}
      {order.status !== "canceled" && !issuer.business_no && (
        <p role="alert" className="text-sm text-destructive">
          사업자등록번호가 없어 발주서에 나오지 않아요.
          {role === "owner"
            ? <> <Link href={`${base}/settings/store`} className={linkClass}>사업자 정보 넣기</Link></>
            : " 대표에게 알려 주세요."}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {PRINTABLE.includes(order.status) && (
          <>
            <Button asChild className="min-h-11"><a href={`${pdf}?download=1`}>PDF 내려받기</a></Button>
            <Button asChild variant="outline" className="min-h-11"><a href={pdf} target="_blank" rel="noreferrer">열어서 인쇄</a></Button>
          </>
        )}
        {writable && order.status === "draft" && (
          <>
            <ConfirmPoButton slug={store.slug} poId={order.id} />
            <Button asChild variant="outline" className="min-h-11"><Link href={`${base}/purchase-orders/${order.id}/edit`}>수정</Link></Button>
          </>
        )}
        {writable && (
          <Button asChild variant="outline" className="min-h-11"><Link href={`${base}/purchase-orders/new?from=${order.id}`}>이 내용으로 새 발주서</Link></Button>
        )}
        {writable && (order.status === "draft" || order.status === "ordered") && <CancelPoButton slug={store.slug} poId={order.id} />}
      </div>

      <Table label="발주 품목" head={["번호", "ISBN", "도서명", "정가", "발주수량", "메모"]}>
        {items.map((i, index) => (
          <tr key={i.book_id}>
            <td>{index + 1}</td>
            <td className="font-mono">{i.books?.isbn13 ?? "-"}</td>
            <td className="min-w-48 whitespace-normal">
              <Link href={`${base}/books/${i.books?.book_code}`} className={linkClass}>{i.books?.title}</Link>
            </td>
            <td className="text-right">{i.list_price === null ? "-" : formatWon(i.list_price)}</td>
            <td className="text-right">{i.qty}</td>
            <td className="max-w-56 whitespace-normal">{i.memo ?? ""}</td>
          </tr>
        ))}
      </Table>
      <p className="text-sm font-medium">품목 {items.length}종 · 수량 {quantity}권 · 정가 합계 {formatWon(amount)}</p>
      <Link href={`${base}/purchase-orders`} className={linkClass}>발주 목록</Link>
    </div>
  );
}
