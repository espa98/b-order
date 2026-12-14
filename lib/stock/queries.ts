import "server-only";

// 로그인 사용자의 세션으로 읽는다(RLS). 쓰기는 app/actions/stock.ts의 DB 함수 호출뿐.
import { classifyQuery } from "@/lib/books/query";
import { createClient } from "@/lib/supabase/server";
import type { LastCost, StockLot } from "./lots";
import type { PickerBook } from "./picker";

export function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error || result.data === null) throw new Error(`조회 실패: ${result.error?.message}`);
  return result.data;
}

/** 행이 없을 수 있는 조회(maybeSingle)용. 없으면 null, 오류만 던진다. */
export function unwrapOptional<T>(result: { data: T | null; error: { message: string } | null }): T | null {
  if (result.error) throw new Error(`조회 실패: ${result.error.message}`);
  return result.data;
}

/** or() 필터 문자열에 넣어도 안전하게 따옴표·역슬래시를 뺀다 */
export const likeValue = (text: string) => `"%${text.replace(/["\\%]/g, "")}%"`;

const PICKER_COLUMNS =
  "id, book_code, variant_label, isbn13, title, price, list_price, on_hand_qty, available_qty, safety_stock, last_cost";

type PickerRow = {
  id: string; book_code: string; variant_label: string | null; isbn13: string | null; title: string;
  price: number; list_price: number | null; on_hand_qty: number; available_qty: number | null; safety_stock: number; last_cost: number | null;
};

/** 바코드·ISBN·도서 코드·제목으로 활성 서점 도서를 찾는다 */
export async function findPickerBooks(storeId: string, text: string): Promise<PickerBook[]> {
  const supabase = await createClient();
  const query = classifyQuery(text, "member");
  let request = supabase.from("books").select(PICKER_COLUMNS).eq("store_id", storeId).eq("is_active", true);
  if (query.kind === "isbn") request = request.eq("isbn13", query.isbn13);
  else if (query.kind === "bookCode") request = request.eq("book_code", query.code);
  else request = request.or(`title.ilike.${likeValue(query.text)},book_code.ilike.${likeValue(query.text)}`);
  return toPickerBooks(storeId, unwrap(await request.order("book_code").limit(20)));
}

/** 도서 id로 (비활성 포함) — 취소한 입고 전표를 다시 등록할 때 */
export async function pickerBooksByIds(storeId: string, ids: string[]): Promise<PickerBook[]> {
  if (ids.length === 0) return [];
  const supabase = await createClient();
  return toPickerBooks(storeId, unwrap(await supabase.from("books").select(PICKER_COLUMNS).eq("store_id", storeId).in("id", ids)));
}

async function toPickerBooks(storeId: string, rows: PickerRow[]): Promise<PickerBook[]> {
  if (rows.length === 0) return [];
  const supabase = await createClient();
  const received = unwrap(
    await supabase.from("receipt_items").select("book_id, receipts!inner(received_at)")
      .eq("store_id", storeId).in("book_id", rows.map((r) => r.id)).is("receipts.canceled_at", null),
  );
  const last = new Map<string, string>();
  for (const item of received) {
    const date = item.receipts.received_at;
    if (date > (last.get(item.book_id) ?? "")) last.set(item.book_id, date);
  }
  return rows.map((r) => ({
    id: r.id,
    bookCode: r.book_code,
    variantLabel: r.variant_label,
    isbn13: r.isbn13,
    title: r.title,
    price: r.price,
    listPrice: r.list_price,
    onHand: r.on_hand_qty,
    available: r.available_qty ?? 0,
    safetyStock: r.safety_stock,
    lastCost: r.last_cost,
    lastReceivedAt: last.get(r.id) ?? null,
  }));
}

/** 그 매입처에서 가장 최근에 산 단가·매입율 (도서별) */
export async function lastCostsBySupplier(storeId: string, supplierId: string, bookIds: string[]) {
  if (bookIds.length === 0) return {} as Record<string, LastCost>;
  const supabase = await createClient();
  const rows = unwrap(
    await supabase.from("receipt_items")
      .select("book_id, unit_cost, purchase_rate, receipts!inner(supplier_id, received_at, created_at)")
      .eq("store_id", storeId).eq("receipts.supplier_id", supplierId).is("receipts.canceled_at", null)
      .in("book_id", bookIds).or("unit_cost.not.is.null,purchase_rate.not.is.null"),
  );
  const order = (r: (typeof rows)[number]) => `${r.receipts.received_at} ${r.receipts.created_at}`;
  const costs: Record<string, LastCost> = {};
  for (const row of [...rows].sort((a, b) => order(a).localeCompare(order(b)))) {
    costs[row.book_id] = { cost: row.unit_cost, rate: row.purchase_rate };
  }
  return costs;
}

/** 도서별 매입율별 재고. 매입율 낮은 순, 미정은 맨 앞 */
export async function lotsByBook(storeId: string, bookIds: string[]) {
  const lots = new Map<string, StockLot[]>();
  if (bookIds.length === 0) return lots;
  const supabase = await createClient();
  const rows = unwrap(
    await supabase.from("stock_lots").select("id, book_id, purchase_rate, qty")
      .eq("store_id", storeId).in("book_id", bookIds)
      .order("purchase_rate", { ascending: true, nullsFirst: true }),
  );
  for (const row of rows) {
    lots.set(row.book_id, [...(lots.get(row.book_id) ?? []), { id: row.id, rate: row.purchase_rate, qty: row.qty }]);
  }
  return lots;
}

export async function listSuppliers(storeId: string, { activeOnly = true } = {}) {
  const supabase = await createClient();
  let request = supabase.from("suppliers").select("id, name, kind, contact, phone, fax, memo, is_active").eq("store_id", storeId);
  if (activeOnly) request = request.eq("is_active", true);
  return unwrap(await request.order("name"));
}
