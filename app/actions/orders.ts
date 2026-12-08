"use server";

// 주문 서버 액션. 쓰기는 DB 함수만 부른다(규칙 2). 권한·전이 검사는 함수가 한다.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { errorMessage, presaleShortages, type DbError, type PresaleShortage } from "@/lib/errors";
import { cancelSchema, completeSchema, orderSchema, purchaseSchema, returnSchema } from "@/lib/orders/schemas";
import { classifyQuick } from "@/lib/orders/quick-search";
import { findCustomers } from "@/lib/orders/queries";
import { likeValue, unwrap } from "@/lib/stock/queries";
import { firstError } from "@/lib/stock/schemas";
import { requireStoreContext } from "@/lib/store/context";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

type Status = Database["public"]["Enums"]["order_status"];
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });
const failRpc = (error: DbError) => fail(errorMessage(error));
const refresh = () => revalidatePath("/s/[slug]", "layout");

export async function createOrder(slug: string, values: unknown): Promise<Result<{ orderId: string; orderNo: string }>> {
  const { store } = await requireStoreContext(slug);
  const parsed = orderSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const { customerId, channel, assigneeId, memo, idemKey, items } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_order", {
    p_store: store.id,
    p_customer: customerId,
    p_items: items.map((i) => ({ book_id: i.bookId, quantity: i.quantity, unit_price: i.unitPrice })),
    p_channel: channel,
    p_idem_key: idemKey,
    p_memo: memo,
    p_assignee: assigneeId,
  });
  if (error) return failRpc(error);
  refresh();
  const order = data as { order_id: string; order_no: string };
  return { ok: true, orderId: order.order_id, orderNo: order.order_no };
}

export async function setOrderStatus(slug: string, orderId: string, to: "confirmed" | "awaiting_stock" | "ready"): Promise<Result> {
  await requireStoreContext(slug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_order_status", { p_order: orderId, p_to: to });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}

export async function reserveOrder(slug: string, orderId: string): Promise<Result<{ reserved: number; shortage: number }>> {
  await requireStoreContext(slug);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reserve_for_order", { p_order: orderId });
  if (error) return failRpc(error);
  refresh();
  const { reserved, shortage } = data as { reserved: number; shortage: number };
  return { ok: true, reserved, shortage };
}

/** 부족하면 ok: false와 shortages를 준다(M-03) */
export async function completeOrder(
  slug: string,
  values: unknown,
): Promise<{ ok: true; presale: boolean } | { ok: false; error: string; shortages?: PresaleShortage[] }> {
  await requireStoreContext(slug);
  const parsed = completeSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const { orderId, paymentMethod, paidAmount, allowNegative, lots } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("complete_order", {
    p_order: orderId, p_payment_method: paymentMethod, p_paid_amount: paidAmount, p_allow_negative: allowNegative,
    p_lots: lots.length ? lots.map((l) => ({ book_id: l.bookId, lot_id: l.lotId, qty: l.qty })) : undefined,
  });
  if (error) {
    const shortages = presaleShortages(error);
    return { ...failRpc(error), shortages: shortages.length ? shortages : undefined };
  }
  refresh();
  return { ok: true, presale: (data as { presale: boolean }).presale };
}

export async function cancelOrder(slug: string, values: unknown): Promise<Result> {
  await requireStoreContext(slug);
  const parsed = cancelSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_order", { p_order: parsed.data.orderId, p_reason: parsed.data.reason });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}

export async function returnSale(slug: string, values: unknown): Promise<Result> {
  await requireStoreContext(slug);
  const parsed = returnSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const { saleId, refundAmount, reason, idemKey, items } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("return_sale", {
    p_sale: saleId,
    p_items: items.map((i) => ({ book_id: i.bookId, quantity: i.quantity, restock_qty: i.restockQty })),
    p_refund_amount: refundAmount,
    p_reason: reason,
    p_idem_key: idemKey,
  });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}

export async function setPurchaseInfo(slug: string, values: unknown): Promise<Result> {
  await requireStoreContext(slug);
  const parsed = purchaseSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const { itemId, supplierId, orderedAt, expectedAt, memo } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_order_item_purchase", {
    p_item: itemId,
    p_supplier: supplierId ?? undefined,
    p_ordered_at: orderedAt ?? undefined,
    p_expected_at: expectedAt ?? undefined,
    p_memo: memo,
  });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}

export async function setAssignee(slug: string, orderId: string, assigneeId: string): Promise<Result> {
  await requireStoreContext(slug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_order_assignee", { p_order: orderId, p_assignee: assigneeId });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}

export async function searchCustomers(slug: string, text: string) {
  const { store } = await requireStoreContext(slug);
  const trimmed = String(text).trim().slice(0, 50);
  return trimmed ? findCustomers(store.id, trimmed) : [];
}

export type ReserveResult =
  | { orderId: string; ok: true; reserved: number; shortage: number; status: Status }
  | { orderId: string; ok: false; error: string };

const orderIds = z.array(z.uuid()).min(1).max(200);

/**
 * receive_stock이 돌려준 "기다리는 주문"을 오래된 순으로 예약한다 (M-08).
 * 주문마다 따로 처리하므로 하나가 실패(그새 취소 등)해도 나머지는 계속한다.
 */
export async function reserveWaitingOrders(slug: string, ids: unknown): Promise<Result<{ results: ReserveResult[] }>> {
  const { store } = await requireStoreContext(slug);
  const parsed = orderIds.safeParse(ids);
  if (!parsed.success) return fail(errorMessage({ message: "INVALID_INPUT" }));

  const supabase = await createClient();
  // 고른 순서와 상관없이 접수가 오래된 주문부터
  const { data: orders, error } = await supabase
    .from("orders").select("id").eq("store_id", store.id).in("id", parsed.data).order("created_at").order("order_no");
  if (error) return failRpc(error);

  const results: ReserveResult[] = [];
  for (const { id } of orders) {
    const { data, error } = await supabase.rpc("reserve_for_order", { p_order: id });
    if (error) results.push({ orderId: id, ok: false, error: errorMessage(error) });
    else results.push({ orderId: id, ok: true, ...(data as { reserved: number; shortage: number; status: Status }) });
  }
  refresh();
  return { ok: true, results };
}

/** 상단 빠른 검색: 한 건이면 상세, 여러 건이면 목록 경로. 없으면 null. */
export async function quickSearch(slug: string, text: string): Promise<string | null> {
  const { store } = await requireStoreContext(slug);
  const base = `/s/${store.slug}`;
  const query = classifyQuick(String(text).slice(0, 100));
  if (!query.value) return null;
  const supabase = await createClient();

  if (query.kind === "orderNo") {
    const rows = unwrap(await supabase.from("orders").select("id").eq("store_id", store.id).eq("order_no", query.value));
    return rows[0] ? `${base}/orders/${rows[0].id}` : null;
  }
  if (query.kind === "bookCode" || query.kind === "isbn") {
    const column = query.kind === "isbn" ? "isbn13" : "book_code";
    const rows = unwrap(await supabase.from("books").select("book_code").eq("store_id", store.id).eq(column, query.value).limit(2));
    if (rows.length === 0) return null;
    return rows.length === 1 ? `${base}/books/${rows[0].book_code}` : `${base}/books?q=${query.value}`;
  }
  if (query.kind === "phone4") {
    const hits = await findCustomers(store.id, query.value, 2);
    if (hits.length === 0) return null;
    return hits.length === 1 ? `${base}/customers/${hits[0].id}` : `${base}/customers?q=${query.value}`;
  }
  // 그 밖의 글자: 도서 제목 → 고객 이름 순으로 목록을 연다
  const books = unwrap(
    await supabase.from("books").select("id").eq("store_id", store.id).ilike("title", likeValue(query.value).slice(1, -1)).limit(1),
  );
  const target = books.length ? "books" : (await findCustomers(store.id, query.value, 1)).length ? "customers" : null;
  return target && `${base}/${target}?q=${encodeURIComponent(query.value)}`;
}
