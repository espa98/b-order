import "server-only";
import { createClient } from "@/lib/supabase/server";
import { unwrap } from "./queries";

/** "반품 처리 대기": v_pending_supplier_returns에 이름을 붙인다 (대표 화면에서만 부른다) */
export async function pendingReturns(storeId: string) {
  const supabase = await createClient();
  const rows = unwrap(
    await supabase.from("v_pending_supplier_returns")
      .select("movement_id, book_id, supplier_id, qty, actor_id, created_at")
      .eq("store_id", storeId).order("created_at"),
  );
  if (rows.length === 0) return [];
  const ids = (key: "book_id" | "supplier_id" | "actor_id") => [...new Set(rows.map((r) => r[key]!))];
  const [books, suppliers, actors] = await Promise.all([
    supabase.from("books").select("id, book_code, variant_label, title").eq("store_id", storeId).in("id", ids("book_id")).then(unwrap),
    supabase.from("suppliers").select("id, name").eq("store_id", storeId).in("id", ids("supplier_id")).then(unwrap),
    supabase.from("profiles").select("id, display_name").in("id", ids("actor_id")).then(unwrap),
  ]);

  return rows.map((r) => {
    const book = books.find((b) => b.id === r.book_id)!;
    return {
      movementId: r.movement_id!,
      bookId: book.id,
      supplierId: r.supplier_id!,
      qty: r.qty!,
      adjustedAt: r.created_at!,
      bookCode: book.book_code,
      variantLabel: book.variant_label,
      title: book.title,
      supplierName: suppliers.find((s) => s.id === r.supplier_id)?.name ?? "-",
      actorName: actors.find((a) => a.id === r.actor_id)?.display_name ?? "-",
    };
  });
}
