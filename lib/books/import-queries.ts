import "server-only";

// 입고 정리 대기 도서: CSV로 등록했고 아직 입고 전표가 한 번도 없는 도서. 로그인 사용자의 세션으로 읽는다(RLS).
import { createClient } from "@/lib/supabase/server";

export type PendingImportBook = {
  id: string; bookCode: string; title: string; author: string; listPrice: number | null; qty: number | null;
};

const PAGE = 1000;

export async function pendingImportBooks(storeId: string): Promise<PendingImportBook[]> {
  const supabase = await createClient();
  // 한 번에 돌려받는 행이 1,000개까지라 끝까지 나눠 읽는다
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("books")
      .select("id, book_code, title, author, list_price, import_qty, receipt_items(id)")
      .eq("store_id", storeId)
      .eq("is_active", true)
      .not("import_batch", "is", null)
      .is("receipt_items", null) // 입고 전표가 한 번도 없는 도서만
      .order("book_code")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`입고 정리 대기 도서 조회 실패: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows
    .map((b) => ({ id: b.id, bookCode: b.book_code, title: b.title, author: b.author ?? "", listPrice: b.list_price, qty: b.import_qty }));
}
