// N-02 콘텐츠 작성. ?book={도서 코드} 또는 ?copy={콘텐츠 id}(복제)
import { PageTitle } from "@/components/backoffice/pages";
import { ContentEditor, type EditorValues } from "@/components/contents/content-editor";
import { editorBook, remainingAi } from "@/lib/contents/queries";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

const EMPTY: EditorValues = { channel: "instagram", audience: "", tone: "다정한", memo: "", body: "", aiGenerated: false };

export default async function NewContentPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ book?: string; copy?: string }>;
}) {
  const { store, role, writable } = await requireStoreContext((await params).slug);
  const { book: code = "", copy = "" } = await searchParams;
  if (!writable) return <p role="alert">읽기 전용 상태라 저장할 수 없어요.</p>;

  let initial = EMPTY;
  let book = /^[A-Z]{1,4}-B\d+$/.test(code) ? await editorBook(store.id, { bookCode: code }) : undefined;
  if (/^[0-9a-f-]{36}$/i.test(copy)) {
    const supabase = await createClient();
    const { data } = await supabase.from("contents").select("*").eq("store_id", store.id).eq("id", copy).maybeSingle();
    if (data) {
      book = await editorBook(store.id, { bookId: data.book_id });
      initial = {
        channel: data.channel,
        audience: data.audience ?? "",
        tone: (data.tone as EditorValues["tone"]) ?? EMPTY.tone,
        memo: data.memo ?? "",
        body: data.body,
        aiGenerated: data.ai_generated,
      };
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>콘텐츠 작성</PageTitle>
      <ContentEditor
        key={`${code}${copy}`}
        slug={store.slug}
        book={book}
        initial={initial}
        remaining={await remainingAi(store.id)}
        isOwner={role === "owner"}
      />
    </div>
  );
}
