"use server";

// 도서·재고 서버 액션. 쓰기는 DB 함수만 부른다(규칙 2). 권한은 함수가 다시 검사한다.
import { revalidatePath } from "next/cache";
import { classifyQuery } from "@/lib/books/query";
import { errorMessage } from "@/lib/errors";
import { E_EXT } from "@/lib/messages";
import { pendingWatches, type Watch } from "@/lib/orders/queries";
import { findPickerBooks, lastCostsBySupplier } from "@/lib/stock/queries";
import {
  adjustSchema, bookCreateSchema, cancelReceiptSchema, bookEditSchema, firstError, receiptSchema, supplierReturnSchema, supplierSchema,
} from "@/lib/stock/schemas";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";
import { yes24Detail, yes24Search } from "@/lib/yes24/server";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });
const failRpc = (error: { message: string; details?: string | null }) => fail(errorMessage(error));

function refresh() {
  revalidatePath("/s/[slug]", "layout");
}

export async function createBook(slug: string, values: unknown): Promise<ActionResult<{ bookCode: string; id: string }>> {
  const { store } = await requireStoreContext(slug);
  const parsed = bookCreateSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_book", { p_store: store.id, p_book: parsed.data });
  if (error) return failRpc(error);
  refresh();
  return { ok: true, bookCode: data[0].book_code, id: data[0].id };
}

export async function updateBook(slug: string, bookId: string, values: unknown): Promise<ActionResult> {
  await requireStoreContext(slug);
  const parsed = bookEditSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_book", { p_book: bookId, p_patch: parsed.data });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}

export async function setBookActive(slug: string, bookId: string, active: boolean): Promise<ActionResult> {
  await requireStoreContext(slug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_book", { p_book: bookId, p_patch: { is_active: active === true } });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}

export type Yes24Candidate = {
  goodsNo: string; isbn13: string | null; title: string; author: string; publisher: string; listPrice: number | null;
};

/** K-02 ① 찾기: 예스24 후보와, ISBN이면 같은 ISBN의 서점 도서(②) */
export async function lookupBook(slug: string, text: string) {
  const { store } = await requireStoreContext(slug);
  const query = classifyQuery(String(text).slice(0, 100), "visitor");
  const keyword = query.kind === "keyword" ? query.text : "";
  if (query.kind === "keyword" && !keyword) return { candidates: [] as Yes24Candidate[], error: undefined };
  try {
    let candidates: Yes24Candidate[];
    if (query.kind === "isbn") {
      const book = await yes24Detail(store.slug, query.isbn13);
      candidates = book ? [book] : [];
    } else {
      candidates = (await yes24Search(store.slug, keyword, 1)).books.slice(0, 10);
    }
    return { candidates, error: undefined };
  } catch (error) {
    console.error("예스24 도서 찾기 실패", error);
    return { candidates: [] as Yes24Candidate[], error: E_EXT };
  }
}

export async function findSameIsbn(slug: string, isbn13: string) {
  const { store } = await requireStoreContext(slug);
  return /^\d{13}$/.test(isbn13) ? findPickerBooks(store.id, isbn13) : [];
}

export async function findStoreBooks(slug: string, text: string) {
  const { store } = await requireStoreContext(slug);
  const trimmed = String(text).trim().slice(0, 100);
  return trimmed ? findPickerBooks(store.id, trimmed) : [];
}

export async function getLastCosts(slug: string, supplierId: string, bookIds: string[]) {
  const { store } = await requireStoreContext(slug);
  return lastCostsBySupplier(store.id, supplierId, bookIds.slice(0, 200));
}

export async function saveSupplier(slug: string, values: unknown, supplierId?: string): Promise<ActionResult<{ id: string }>> {
  const { store } = await requireStoreContext(slug);
  const parsed = supplierSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_supplier", {
    p_store: store.id, p_data: parsed.data, p_supplier: supplierId,
  });
  if (error) return failRpc(error);
  refresh();
  return { ok: true, id: data };
}

export async function setSupplierActive(slug: string, supplierId: string, active: boolean): Promise<ActionResult> {
  await requireStoreContext(slug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_supplier_active", { p_supplier: supplierId, p_active: active === true });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}

export type ReceiveCandidate = {
  order_id: string; order_no: string; created_at: string; customer_name: string;
  book_id: string; book_code: string; title: string; needed: number;
};

export async function receiveStock(
  slug: string,
  values: unknown,
): Promise<ActionResult<{ candidates: ReceiveCandidate[]; watches: Watch[] }>> {
  const { store } = await requireStoreContext(slug);
  const parsed = receiptSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const { supplierId, receivedAt, invoiceNo, idemKey, items } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("receive_stock", {
    p_store: store.id,
    p_supplier: supplierId,
    p_items: items.map((i) => ({ book_id: i.bookId, qty: i.qty, unit_cost: i.unitCost, purchase_rate: i.purchaseRate })),
    p_idem_key: idemKey,
    p_received_at: receivedAt,
    p_invoice_no: invoiceNo,
  });
  if (error) return failRpc(error);
  refresh();
  // 입고한 도서의 입고 안내 대상도 함께 보여 준다 (F-CUST-05). 조회 실패가 저장 성공을 가리지 않게 한다.
  const watches = await pendingWatches(store.id, items.map((i) => i.bookId)).catch((e) => {
    console.error("입고 안내 대상 조회 실패", e);
    return [];
  });
  return { ok: true, candidates: (data as { candidates: ReceiveCandidate[] }).candidates, watches };
}

/** 입고 전표 취소 (대표). 재고를 되돌리고 전표에 취소 표시. 다시 등록은 /receipts/new?from= */
export async function cancelReceipt(slug: string, values: unknown): Promise<ActionResult> {
  await requireStoreContext(slug);
  const parsed = cancelReceiptSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_receipt", { p_receipt: parsed.data.receiptId, p_reason: parsed.data.reason });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}

export async function adjustStock(
  slug: string,
  values: unknown,
): Promise<ActionResult<{ movementId: string; onHand: number }>> {
  await requireStoreContext(slug);
  const parsed = adjustSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const { bookId, delta, reason, supplierId, memo, lotId, idemKey } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("adjust_stock", {
    p_book: bookId, p_delta: delta, p_reason: reason, p_idem_key: idemKey,
    p_supplier: supplierId ?? undefined, p_memo: memo, p_lot: lotId ?? undefined,
  });
  if (error) return failRpc(error);
  refresh();
  const result = data as { movement_id: string; on_hand: number };
  return { ok: true, movementId: result.movement_id, onHand: result.on_hand };
}

export async function createSupplierReturn(slug: string, values: unknown): Promise<ActionResult> {
  const { store } = await requireStoreContext(slug);
  const parsed = supplierReturnSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const { supplierId, returnedAt, memo, items } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_supplier_return", {
    p_store: store.id,
    p_supplier: supplierId,
    p_items: items.map((i) => ({ movement_id: i.movementId, qty: i.qty, unit_cost: i.unitCost })),
    p_returned_at: returnedAt,
    p_memo: memo,
  });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}
