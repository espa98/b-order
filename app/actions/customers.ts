"use server";

// 고객·입고 안내 서버 액션. 쓰기는 DB 함수만 부른다.
import { revalidatePath } from "next/cache";
import { errorMessage, type DbError } from "@/lib/errors";
import { customerSchema } from "@/lib/orders/schemas";
import { pendingWatches } from "@/lib/orders/queries";
import { findPickerBooks } from "@/lib/stock/queries";
import { firstError } from "@/lib/stock/schemas";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type SaveCustomerResult =
  | { ok: true; id: string }
  | { ok: false; error: string; duplicate?: { id: string; name: string } };

const failRpc = (error: DbError) => ({ ok: false as const, error: errorMessage(error) });
const refresh = () => revalidatePath("/s/[slug]", "layout");

export async function saveCustomer(slug: string, values: unknown, customerId?: string): Promise<SaveCustomerResult> {
  const { store } = await requireStoreContext(slug);
  const parsed = customerSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_customer", {
    p_store: store.id, p_data: parsed.data, p_customer: customerId,
  });
  if (error) {
    // 중복이면 기존 고객을 알려 줘서 바로 고를 수 있게 한다 (F-CUST-01)
    if (error.message === "DUPLICATE_PHONE" && error.details) {
      const duplicate = JSON.parse(error.details) as { id: string; name: string };
      return { ok: false, error: `이미 등록된 손님이에요: ${duplicate.name}`, duplicate };
    }
    return failRpc(error);
  }
  refresh();
  return { ok: true, id: data };
}

export async function mergeCustomers(slug: string, fromId: string, intoId: string): Promise<Result> {
  await requireStoreContext(slug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("merge_customers", { p_from: fromId, p_into: intoId });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}

export async function addWatch(slug: string, bookId: string, customerId: string): Promise<Result> {
  await requireStoreContext(slug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_restock_watch", { p_book: bookId, p_customer: customerId });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}

export async function markNotified(slug: string, watchId: string): Promise<Result> {
  await requireStoreContext(slug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_watch_notified", { p_watch: watchId });
  if (error) return failRpc(error);
  refresh();
  return { ok: true };
}

export async function getWatches(slug: string, bookIds: string[]) {
  const { store } = await requireStoreContext(slug);
  return pendingWatches(store.id, bookIds.slice(0, 200));
}

export async function searchBooksForWatch(slug: string, text: string) {
  const { store } = await requireStoreContext(slug);
  const trimmed = String(text).trim().slice(0, 100);
  return trimmed ? findPickerBooks(store.id, trimmed) : [];
}
