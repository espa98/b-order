import "server-only";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

/** 첫 설정 체크리스트 (B-01, UF-04): 대표에게만, 모두 끝나면 숨긴다. */
export async function SetupChecklist({ storeId, slug }: { storeId: string; slug: string }) {
  const supabase = await createClient();
  const head = { count: "exact", head: true } as const;
  const [store, books, staff, invites, orders] = await Promise.all([
    supabase.from("stores").select("address, phone, business_hours").eq("id", storeId).single(),
    supabase.from("books").select("id", head).eq("store_id", storeId),
    supabase.from("memberships").select("id", head).eq("store_id", storeId).eq("role", "staff"),
    supabase.from("invitations").select("id", head).eq("store_id", storeId).eq("role", "staff"),
    supabase.from("orders").select("id", head).eq("store_id", storeId),
  ]);
  const failed = [store, books, staff, invites, orders].find((r) => r.error);
  if (failed || !store.data) {
    console.error("첫 설정 확인 실패", failed?.error?.message);
    return null;
  }
  const base = `/s/${slug}`;
  const items = [
    { label: "매장 정보", href: `${base}/settings/store`, done: !!(store.data.address || store.data.phone || store.data.business_hours) },
    { label: "도서 등록", href: `${base}/books/new`, done: !!books.count },
    { label: "직원 초대", href: `${base}/settings/members`, done: !!(staff.count || invites.count) },
    { label: "첫 주문", href: `${base}/orders/new`, done: !!orders.count },
  ];
  const done = items.filter((i) => i.done).length;
  if (done === items.length) return null;
  return (
    <section aria-label="첫 설정" className="flex flex-col gap-1 rounded-xl border p-3">
      <h2 className="font-semibold">첫 설정 <span className="text-muted-foreground">{done}/{items.length}</span></h2>
      <ol className="divide-y text-sm">
        {items.map((item, i) => (
          <li key={item.label}>
            <Link href={item.href} className="flex min-h-11 items-center justify-between gap-2">
              <span>{i + 1}. {item.label}</span>
              <span className={item.done ? "text-green-700" : "text-muted-foreground"}>{item.done ? "완료 ✓" : "하러 가기"}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
