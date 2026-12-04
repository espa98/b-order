// N-02 콘텐츠 수정
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/backoffice/pages";
import { ContentEditor, type EditorValues } from "@/components/contents/content-editor";
import { textareaClass } from "@/components/orders/customer-form";
import { CHANNELS, TONES } from "@/lib/contents/labels";
import { editorBook, remainingAi } from "@/lib/contents/queries";
import { currentUserId } from "@/lib/orders/queries";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

export default async function ContentPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { store, role, writable } = await requireStoreContext(slug);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.from("contents").select("*").eq("store_id", store.id).eq("id", id).maybeSingle();
  if (error) throw new Error(`콘텐츠 조회 실패: ${error.message}`);
  if (!data) notFound();
  const book = await editorBook(store.id, { bookId: data.book_id });

  if (!writable) {
    return (
      <div className="flex max-w-2xl flex-col gap-3">
        <PageTitle>{CHANNELS[data.channel].label} 콘텐츠</PageTitle>
        <p className="text-sm text-muted-foreground">{book?.title} · 읽기 전용 상태예요.</p>
        <textarea aria-label="내용" readOnly rows={12} value={data.body} className={textareaClass} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>콘텐츠 수정</PageTitle>
      <ContentEditor
        slug={store.slug}
        contentId={data.id}
        canDelete={role === "owner" || data.author_id === (await currentUserId())}
        book={book}
        initial={{
          channel: data.channel,
          audience: data.audience ?? "",
          tone: TONES.find((t) => t === data.tone) ?? TONES[0],
          memo: data.memo ?? "",
          body: data.body,
          aiGenerated: data.ai_generated,
        } satisfies EditorValues}
        remaining={await remainingAi(store.id)}
        isOwner={role === "owner"}
      />
    </div>
  );
}
