import "server-only";
import type { PickerBook } from "@/lib/stock/picker";
import { pickerBooksByIds, unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

/** 발주서 한 건과 품목(담은 순서). 이 서점 것이 아니면 null */
export async function getPurchaseOrder(storeId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("purchase_orders")
      .select("id, po_no, status, ordered_at, expected_at, memo, canceled_at, cancel_reason, created_by, created_at, supplier_id, suppliers(name, contact, phone, fax, partner_code), purchase_order_items(line_no, book_id, qty, list_price, memo, books(book_code, isbn13, title))")
      .eq("store_id", storeId).eq("id", id)
      .order("line_no", { referencedTable: "purchase_order_items" })
      .maybeSingle();
  if (error) throw new Error(`발주서 조회 실패: ${error.message}`);
  return data;
}

export type PoLine = { book: PickerBook; qty: number; memo: string };

/** 작성 화면에 채울 품목. 정가·보유는 지금 값이다 */
export async function poLines(storeId: string, items: { book_id: string; qty: number; memo: string | null }[]): Promise<PoLine[]> {
  const books = await pickerBooksByIds(storeId, items.map((i) => i.book_id));
  return items.flatMap((i) => {
    const book = books.find((b) => b.id === i.book_id);
    return book ? [{ book, qty: i.qty, memo: i.memo ?? "" }] : [];
  });
}

export async function issuerInfo(storeId: string) {
  const supabase = await createClient();
  return unwrap(await supabase.rpc("purchase_order_issuer", { p_store: storeId })) as {
    name: string; address: string | null; phone: string | null; fax: string | null;
    business_no: string | null; business_name: string | null;
    representative_name: string | null; business_type: string | null; business_item: string | null;
  };
}
