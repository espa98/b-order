"use server";

// 주문 서버 액션. 6단계에서는 입고 후 예약(M-08)에 쓸 것만 둔다. 화면 연결과 나머지 액션은 7단계.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { errorMessage } from "@/lib/errors";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

export type ReserveResult =
  | { orderId: string; ok: true; reserved: number; shortage: number; status: Database["public"]["Enums"]["order_status"] }
  | { orderId: string; ok: false; error: string };

const orderIds = z.array(z.uuid()).min(1).max(200);

/**
 * receive_stock이 돌려준 "기다리는 주문"을 오래된 순으로 예약한다.
 * 주문마다 따로 처리하므로 하나가 실패(그새 취소 등)해도 나머지는 계속한다.
 */
export async function reserveWaitingOrders(
  slug: string,
  ids: unknown,
): Promise<{ ok: true; results: ReserveResult[] } | { ok: false; error: string }> {
  const { store } = await requireStoreContext(slug);
  const parsed = orderIds.safeParse(ids);
  if (!parsed.success) return { ok: false, error: errorMessage({ message: "INVALID_INPUT" }) };

  const supabase = await createClient();
  // 고른 순서와 상관없이 접수가 오래된 주문부터
  const { data: orders, error } = await supabase
    .from("orders")
    .select("id")
    .eq("store_id", store.id)
    .in("id", parsed.data)
    .order("created_at")
    .order("order_no");
  if (error) return { ok: false, error: errorMessage(error) };

  const results: ReserveResult[] = [];
  for (const { id } of orders) {
    const { data, error } = await supabase.rpc("reserve_for_order", { p_order: id });
    if (error) results.push({ orderId: id, ok: false, error: errorMessage(error) });
    else results.push({ orderId: id, ok: true, ...(data as { reserved: number; shortage: number; status: Database["public"]["Enums"]["order_status"] }) });
  }
  revalidatePath("/s/[slug]", "layout");
  return { ok: true, results };
}
