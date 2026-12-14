"use server";

// 발주 서버 액션. 쓰기는 DB 함수만 부른다(규칙 2). 권한은 함수가 다시 검사한다.
import { revalidatePath } from "next/cache";
import { errorMessage } from "@/lib/errors";
import { purchaseOrderSchema } from "@/lib/purchase/schemas";
import { firstError } from "@/lib/stock/schemas";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });

function done() {
  revalidatePath("/s/[slug]", "layout");
  return { ok: true as const };
}

/** confirm이면 저장한 뒤 바로 발주 확정. 확정만 실패해도 저장한 발주서 id는 돌려준다. */
export async function savePurchaseOrder(slug: string, values: unknown, confirm: boolean): Promise<
  { ok: true; id: string; confirmError?: string } | { ok: false; error: string }
> {
  const { store } = await requireStoreContext(slug);
  const parsed = purchaseOrderSchema.safeParse(values);
  if (!parsed.success) return fail(firstError(parsed.error));
  const { supplierId, expectedAt, memo, idemKey, poId, items } = parsed.data;
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("save_purchase_order", {
    p_store: store.id,
    p_supplier: supplierId,
    p_items: items.map((i) => ({ book_id: i.bookId, qty: i.qty, memo: i.memo })),
    p_idem_key: idemKey,
    p_expected_at: expectedAt ?? undefined,
    p_memo: memo,
    p_po: poId ?? undefined,
  });
  if (error) return fail(errorMessage(error));
  const confirmed = confirm ? await supabase.rpc("confirm_purchase_order", { p_po: id }) : null;
  done();
  return { ok: true, id, confirmError: confirmed?.error ? errorMessage(confirmed.error) : undefined };
}

export async function confirmPurchaseOrder(slug: string, poId: string): Promise<Result> {
  await requireStoreContext(slug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_purchase_order", { p_po: poId });
  return error ? fail(errorMessage(error)) : done();
}

export async function cancelPurchaseOrder(slug: string, poId: string, reason: string): Promise<Result> {
  await requireStoreContext(slug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_purchase_order", { p_po: poId, p_reason: String(reason).slice(0, 200) });
  return error ? fail(errorMessage(error)) : done();
}
