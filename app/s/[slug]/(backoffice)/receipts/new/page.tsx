// K-05 입고 전표 등록 (?book={도서 코드}면 미리 담는다, ?from={전표 id}면 그 전표 내용으로 채운다: 취소 후 다시 등록)
import { PageTitle } from "@/components/backoffice/pages";
import { ReceiptEditor, type ReceiptDraft } from "@/components/inventory/receipt-editor";
import { seoulToday } from "@/components/inventory/ui";
import { findPickerBooks, listSuppliers, pickerBooksByIds } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

export default async function NewReceiptPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ book?: string; from?: string }>;
}) {
  const { store, writable } = await requireStoreContext((await params).slug);
  const { book = "", from = "" } = await searchParams;
  if (!writable) return <p role="alert">읽기 전용 상태라 저장할 수 없어요.</p>;
  const initial = /^[A-Z]{1,4}-B\d+$/.test(book) ? (await findPickerBooks(store.id, book))[0] : undefined;
  const draft = /^[0-9a-f-]{36}$/i.test(from) ? await receiptDraft(store.id, from) : undefined;

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>입고 전표 등록</PageTitle>
      {draft && <p role="status" className="text-sm text-muted-foreground">취소한 전표의 내용을 채웠어요. 고칠 곳을 바꾼 뒤 저장해 주세요.</p>}
      <ReceiptEditor
        slug={store.slug}
        storeName={store.name}
        suppliers={await listSuppliers(store.id)}
        today={seoulToday()}
        initialBook={initial}
        draft={draft}
      />
    </div>
  );
}

async function receiptDraft(storeId: string, receiptId: string): Promise<ReceiptDraft | undefined> {
  const supabase = await createClient();
  const { data: receipt, error } = await supabase.from("receipts")
    .select("supplier_id, received_at, invoice_no, receipt_items(book_id, qty, purchase_rate)")
    .eq("store_id", storeId).eq("id", receiptId).maybeSingle();
  if (error) throw new Error(`입고 전표 조회 실패: ${error.message}`);
  if (!receipt) return undefined;
  const books = await pickerBooksByIds(storeId, [...new Set(receipt.receipt_items.map((i) => i.book_id))]);
  return {
    supplierId: receipt.supplier_id,
    receivedAt: receipt.received_at,
    invoiceNo: receipt.invoice_no ?? "",
    lines: receipt.receipt_items.flatMap((i) => {
      const found = books.find((b) => b.id === i.book_id);
      return found ? [{ book: found, qty: i.qty, rate: i.purchase_rate }] : [];
    }),
  };
}
