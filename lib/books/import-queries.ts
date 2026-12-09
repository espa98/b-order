import "server-only";

// 입고 정리 대기 도서: CSV로 등록했고 아직 입고 전표가 한 번도 없는 도서. 로그인 사용자의 세션으로 읽는다(RLS).
import { createClient } from "@/lib/supabase/server";

export type PendingImportBook = {
  id: string; bookCode: string; title: string; author: string; listPrice: number | null; qty: number | null;
};

export async function pendingImportBooks(storeId: string): Promise<PendingImportBook[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("books")
    .select("id, book_code, title, author, list_price, import_qty, receipt_items(id)")
    .eq("store_id", storeId)
    .eq("is_active", true)
    .not("import_batch", "is", null)
    .order("book_code")
    .limit(1000);
  if (error) throw new Error(`입고 정리 대기 도서 조회 실패: ${error.message}`);
  return data
    .filter((b) => b.receipt_items.length === 0)
    .map((b) => ({ id: b.id, bookCode: b.book_code, title: b.title, author: b.author ?? "", listPrice: b.list_price, qty: b.import_qty }));
}
