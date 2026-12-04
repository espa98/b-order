// K-02 도서 등록
import { PageTitle } from "@/components/backoffice/pages";
import { BookForm } from "@/components/inventory/book-form";
import { listSuppliers } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";

export default async function NewBookPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ isbn?: string }>;
}) {
  const { store, writable } = await requireStoreContext((await params).slug);
  const { isbn = "" } = await searchParams;
  if (!writable) return <p role="alert">읽기 전용 상태라 저장할 수 없어요.</p>;

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>도서 등록</PageTitle>
      <BookForm slug={store.slug} suppliers={await listSuppliers(store.id)} initialIsbn={/^\d{13}$/.test(isbn) ? isbn : ""} />
    </div>
  );
}
