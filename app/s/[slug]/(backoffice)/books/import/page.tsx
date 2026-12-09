// K-11 CSV로 도서 등록
import { PageTitle } from "@/components/backoffice/pages";
import { BookImport } from "@/components/inventory/book-import";
import { requireStoreContext } from "@/lib/store/context";

export default async function BookImportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { store, writable } = await requireStoreContext((await params).slug);
  if (!writable) return <p role="alert">읽기 전용 상태라 저장할 수 없어요.</p>;
  return (
    <div className="flex flex-col gap-4">
      <PageTitle>CSV로 도서 등록</PageTitle>
      <BookImport slug={store.slug} />
    </div>
  );
}
