// O-02 주문 등록. ?book={도서 코드} 또는 ?isbn= 이면 도서를 미리 담는다.
import { PageTitle } from "@/components/backoffice/pages";
import { OrderEditor } from "@/components/orders/order-editor";
import { currentUserId, listMembers } from "@/lib/orders/queries";
import { findPickerBooks } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";

export default async function NewOrderPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ book?: string; isbn?: string }>;
}) {
  const { store, writable } = await requireStoreContext((await params).slug);
  const { book = "", isbn = "" } = await searchParams;
  if (!writable) return <p role="alert">읽기 전용 상태라 저장할 수 없어요.</p>;

  const query = /^[A-Z]{1,4}-B\d+$/.test(book) ? book : /^\d{13}$/.test(isbn) ? isbn : "";
  const initialBooks = query ? await findPickerBooks(store.id, query) : [];

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>주문 등록</PageTitle>
      <OrderEditor
        key={query}
        slug={store.slug}
        members={await listMembers(store.id)}
        myId={await currentUserId()}
        initialBooks={initialBooks}
        initialIsbn={query === isbn && isbn && initialBooks.length === 0 ? isbn : undefined}
      />
    </div>
  );
}
