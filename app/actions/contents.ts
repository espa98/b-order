"use server";

// 콘텐츠 저장·삭제. contents는 멤버가 직접 쓸 수 있는 표다(RLS: 쓰기 가능한 서점, 삭제는 작성자·대표).
import { revalidatePath } from "next/cache";
import { E_SAVE } from "@/lib/errors";
import { saveContentSchema } from "@/lib/contents/labels";
import { firstError } from "@/lib/stock/schemas";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

export async function saveContent(slug: string, values: unknown, contentId?: string): Promise<Result> {
  const { store } = await requireStoreContext(slug);
  const parsed = saveContentSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { bookId, channel, audience, tone, memo, body, aiGenerated } = parsed.data;
  const row = { channel, audience, tone, memo, body, ai_generated: aiGenerated };
  const supabase = await createClient();
  // RLS에 막힌 수정은 오류 없이 0행이므로 select로 확인한다. 다른 서점 도서는 복합 외래 키가 막는다.
  const { data, error } = contentId
    ? await supabase.from("contents").update(row).eq("store_id", store.id).eq("id", contentId).select("id")
    : await supabase.from("contents").insert({ ...row, store_id: store.id, book_id: bookId }).select("id");
  if (error || !data?.length) return { ok: false, error: E_SAVE };
  revalidatePath("/s/[slug]", "layout");
  return { ok: true };
}

export async function deleteContent(slug: string, contentId: string): Promise<Result> {
  const { store } = await requireStoreContext(slug);
  const supabase = await createClient();
  const { data, error } = await supabase.from("contents").delete().eq("store_id", store.id).eq("id", contentId).select("id");
  if (error || !data?.length) return { ok: false, error: "삭제하지 못했어요. 작성자나 대표만 삭제할 수 있어요." };
  revalidatePath("/s/[slug]", "layout");
  return { ok: true };
}
