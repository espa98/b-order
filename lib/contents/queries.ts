import "server-only";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";
import { yes24CoverUrl } from "@/lib/yes24/types";

/** 이번 달 남은 AI 횟수 (멤버가 읽을 수 있는 사용량과 요금제 한도) */
export async function remainingAi(storeId: string) {
  const supabase = await createClient();
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()).slice(0, 7);
  const [store, usage] = await Promise.all([
    supabase.from("stores").select("plans(max_ai_per_month)").eq("id", storeId).single().then(unwrap),
    supabase.from("usage_counters").select("ai_public_count, ai_member_count").eq("store_id", storeId).eq("month", month).maybeSingle(),
  ]);
  const used = (usage.data?.ai_public_count ?? 0) + (usage.data?.ai_member_count ?? 0);
  return Math.max((store.plans?.max_ai_per_month ?? 0) - used, 0);
}

export async function editorBook(storeId: string, filter: { bookCode: string } | { bookId: string }) {
  const supabase = await createClient();
  const request = supabase.from("books").select("id, book_code, title, variant_label, yes24_goods_no").eq("store_id", storeId);
  const { data } = await ("bookCode" in filter ? request.eq("book_code", filter.bookCode) : request.eq("id", filter.bookId)).maybeSingle();
  return data
    ? {
        id: data.id,
        bookCode: data.book_code,
        title: data.title,
        variantLabel: data.variant_label,
        coverUrl: data.yes24_goods_no ? yes24CoverUrl(data.yes24_goods_no) : null,
      }
    : undefined;
}
