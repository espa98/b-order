import "server-only";

// 로그인 사용자의 세션으로 읽는다(RLS). 목록의 연락처는 서버에서 가려 보낸다 (C-08).
import { maskPhone } from "@/lib/format";
import { likeValue, unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

export type CustomerHit = {
  id: string;
  name: string;
  maskedPhone: string;
  totalOrders: number;
  lastOrderAt: string | null;
};

const HIT_COLUMNS = "id, name, phone, total_orders, last_order_at";

type HitRow = { id: string; name: string; phone: string | null; total_orders: number; last_order_at: string | null };

export const toCustomerHit = (c: HitRow): CustomerHit => ({
  id: c.id,
  name: c.name,
  maskedPhone: c.phone ? maskPhone(c.phone) : "-",
  totalOrders: c.total_orders,
  lastOrderAt: c.last_order_at,
});

/** 이름 일부 또는 연락처(뒤 4자리 포함). 병합된 고객은 빼고. */
export function customerFilter(text: string) {
  const digits = text.replace(/[\s-]/g, "");
  if (/^\d{4}$/.test(digits)) return `phone_normalized.ilike."%${digits}"`;
  if (/^\d{5,}$/.test(digits)) return `phone_normalized.ilike."%${digits}%"`;
  return `name.ilike.${likeValue(text)}`;
}

export async function findCustomers(storeId: string, text: string, limit = 10): Promise<CustomerHit[]> {
  const supabase = await createClient();
  const rows = unwrap(
    await supabase.from("customers").select(HIT_COLUMNS).eq("store_id", storeId).is("merged_into", null)
      .or(customerFilter(text)).order("name").limit(limit),
  );
  return rows.map(toCustomerHit);
}

/** 담당자 선택 목록: 활성 멤버 */
export async function listMembers(storeId: string) {
  const supabase = await createClient();
  const rows = unwrap(
    await supabase.from("memberships")
      .select("user_id, profiles!memberships_user_id_fkey(display_name)")
      .eq("store_id", storeId).eq("status", "active"),
  );
  return rows.map((r) => ({ id: r.user_id, name: r.profiles?.display_name ?? "-" })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function currentUserId() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user!.id;
}

/** 그 도서들의 입고 안내 대상(아직 안내하지 않은 것) */
export async function pendingWatches(storeId: string, bookIds: string[]) {
  if (bookIds.length === 0) return [];
  const supabase = await createClient();
  const rows = unwrap(
    await supabase.from("restock_watches")
      .select("id, books(book_code, title), customers(name, phone)")
      .eq("store_id", storeId).in("book_id", bookIds).is("notified_at", null).order("created_at"),
  );
  // 안내하려면 전체 연락처가 필요하다
  return rows.map((r) => ({
    id: r.id,
    bookCode: r.books?.book_code ?? "",
    title: r.books?.title ?? "",
    customerName: r.customers?.name ?? "",
    phone: r.customers?.phone ?? "",
  }));
}
export type Watch = Awaited<ReturnType<typeof pendingWatches>>[number];
