// K-10 입고 전표 상세: 품목(정가·매입율·단가·수량·매입금액), 대표는 [전표 취소], 취소한 전표는 [이 내용으로 다시 등록]
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/backoffice/pages";
import { BookCode } from "@/components/book-code";
import { CancelReceiptButton } from "@/components/inventory/cancel-receipt";
import { formatDateTime, linkClass, Table } from "@/components/inventory/ui";
import { Button } from "@/components/ui/button";
import { formatWon } from "@/lib/format";
import { requireStoreContext } from "@/lib/store/context";
import { memberNames } from "@/lib/store/member-names";
import { createClient } from "@/lib/supabase/server";

export default async function ReceiptDetailPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { store, role, writable } = await requireStoreContext(slug);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const base = `/s/${store.slug}`;
  const supabase = await createClient();

  const { data: receipt, error } = await supabase.from("receipts")
      .select("id, received_at, invoice_no, memo, actor_id, created_at, canceled_at, canceled_by, cancel_reason, suppliers(name), receipt_items(id, book_id, qty, unit_cost, list_price, purchase_rate, books(book_code, title, variant_label, on_hand_qty))")
    .eq("store_id", store.id).eq("id", id).maybeSingle();
  if (error) throw new Error(`입고 전표 조회 실패: ${error.message}`);
  if (!receipt) notFound();
  const names = await memberNames(store.id);
  const items = [...receipt.receipt_items].sort((a, b) => (a.books?.book_code ?? "").localeCompare(b.books?.book_code ?? ""));
  const totalQty = items.reduce((sum, i) => sum + i.qty, 0);
  const totalAmount = items.reduce((sum, i) => sum + i.qty * (i.unit_cost ?? 0), 0);

  // 취소 미리보기: 도서별로 합친다
  const preview = [...new Map(items.map((i) => [i.book_id, i])).values()].map((i) => ({
    bookId: i.book_id,
    bookCode: i.books?.book_code ?? "",
    title: i.books?.title ?? "",
    qty: items.filter((x) => x.book_id === i.book_id).reduce((sum, x) => sum + x.qty, 0),
    onHand: i.books?.on_hand_qty ?? 0,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTitle>입고 전표</PageTitle>
        <Link href={`${base}/receipts`} className={linkClass}>입고 목록</Link>
      </div>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        {[
          ["입고일", receipt.received_at],
          ["매입처", receipt.suppliers?.name ?? "-"],
          ["명세서 번호", receipt.invoice_no ?? "-"],
          ["처리자", `${names.get(receipt.actor_id) ?? "-"} · ${formatDateTime(receipt.created_at)}`],
          ...(receipt.memo ? [["메모", receipt.memo]] : []),
        ].map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {receipt.canceled_at && (
        <div role="status" className="flex flex-col gap-2 rounded-lg bg-muted p-3 text-sm">
          <p className="font-medium">취소한 전표예요. 재고는 되돌렸어요.</p>
          <p>
            {formatDateTime(receipt.canceled_at)} · {names.get(receipt.canceled_by ?? "") ?? "-"} · 사유: {receipt.cancel_reason}
          </p>
          {writable && (
            <Button asChild className="min-h-11 self-start">
              <Link href={`${base}/receipts/new?from=${receipt.id}`}>이 내용으로 다시 등록</Link>
            </Button>
          )}
        </div>
      )}

      <Table label="입고 품목" head={["도서", "정가", "매입율", "단가", "수량", "매입금액"]}>
        {items.map((i) => (
          <tr key={i.id}>
            <td>
              <BookCode code={i.books?.book_code ?? ""} variantLabel={i.books?.variant_label ?? null} /> {i.books?.title}
            </td>
            <td className="text-right">{i.list_price === null ? "-" : formatWon(i.list_price)}</td>
            <td className="text-right">{i.purchase_rate === null ? "-" : `${i.purchase_rate}%`}</td>
            <td className="text-right">{i.unit_cost === null ? "-" : formatWon(i.unit_cost)}</td>
            <td className="text-right">{i.qty}</td>
            <td className="text-right">{i.unit_cost === null ? "-" : formatWon(i.unit_cost * i.qty)}</td>
          </tr>
        ))}
      </Table>
      <p className="text-sm font-medium">합계 {totalQty}권 · 매입금액 {formatWon(totalAmount)}</p>

      {!receipt.canceled_at && writable && role === "owner" && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">잘못 입고했다면 전표를 취소하고 다시 등록해 주세요.</p>
          <div><CancelReceiptButton slug={store.slug} receiptId={receipt.id} preview={preview} /></div>
        </div>
      )}
    </div>
  );
}
