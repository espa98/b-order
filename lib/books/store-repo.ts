import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { StoreBookRepo } from "./search";
import type { StoreBookRecord } from "./types";

const COLUMNS =
  "id, book_code, variant_label, isbn13, yes24_goods_no, title, author, publisher, list_price, price, on_hand_qty, reserved_qty, available_qty, safety_stock, tags, memo";
const MATCH_LIMIT = 200;

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error || result.data === null) throw new Error(`서점 도서 조회 실패: ${result.error?.message}`);
  return result.data;
}

/** 로그인 사용자의 세션으로 읽는다(RLS). 다른 서점 도서는 나오지 않는다. */
export async function storeBookRepo(storeId: string): Promise<StoreBookRepo> {
  const supabase = await createClient();
  const books = () => supabase.from("books").select(COLUMNS).eq("store_id", storeId).eq("is_active", true);

  const toRecords = (rows: NonNullable<Awaited<ReturnType<typeof books>>["data"]>): StoreBookRecord[] =>
    rows.map((r) => ({
      id: r.id,
      bookCode: r.book_code,
      variantLabel: r.variant_label,
      isbn13: r.isbn13,
      goodsNo: r.yes24_goods_no,
      title: r.title,
      author: r.author,
      publisher: r.publisher,
      listPrice: r.list_price,
      price: r.price,
      onHand: r.on_hand_qty,
      reserved: r.reserved_qty,
      available: r.available_qty ?? r.on_hand_qty - r.reserved_qty,
      safetyStock: r.safety_stock,
      tags: r.tags,
      memo: r.memo,
    }));

  return {
    async byIsbns(isbns) {
      return toRecords(unwrap(await books().in("isbn13", isbns)));
    },
    async byCode(code) {
      return toRecords(unwrap(await books().eq("book_code", code)));
    },
    async byKeyword(text) {
      // or() 문자열에 검색어를 끼워 넣지 않고 열마다 따로 묻는다
      const pattern = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
      const results = await Promise.all(
        (["title", "author", "publisher"] as const).map((column) =>
          books().ilike(column, pattern).order("book_code").limit(MATCH_LIMIT),
        ),
      );
      const rows = results.flatMap((result) => unwrap(result));
      return toRecords([...new Map(rows.map((r) => [r.id, r])).values()]);
    },
    async waitingOrderCount(bookIds) {
      const rows = unwrap(
        await supabase
          .from("order_items")
          .select("order_id, quantity, reserved_qty, orders!inner(status)")
          .eq("store_id", storeId)
          .in("book_id", bookIds)
          .eq("orders.status", "awaiting_stock"),
      );
      return new Set(rows.filter((r) => r.reserved_qty < r.quantity).map((r) => r.order_id)).size;
    },
    async restockWatchCount(bookIds) {
      const { count, error } = await supabase
        .from("restock_watches")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .in("book_id", bookIds)
        .is("notified_at", null);
      if (error) throw new Error(`입고 안내 대상 조회 실패: ${error.message}`);
      return count ?? 0;
    },
  };
}
