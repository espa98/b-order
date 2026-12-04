// K-05 입고 전표 등록 (?book={도서 코드}면 미리 담는다)
import { PageTitle } from "@/components/backoffice/pages";
import { ReceiptEditor } from "@/components/inventory/receipt-editor";
import { seoulToday } from "@/components/inventory/ui";
import { findPickerBooks, listSuppliers } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";

export default async function NewReceiptPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ book?: string }>;
}) {
  const { store, writable } = await requireStoreContext((await params).slug);
  const { book = "" } = await searchParams;
  if (!writable) return <p role="alert">읽기 전용 상태라 저장할 수 없어요.</p>;
  const initial = /^[A-Z]{1,4}-B\d+$/.test(book) ? (await findPickerBooks(store.id, book))[0] : undefined;

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>입고 전표 등록</PageTitle>
      <ReceiptEditor slug={store.slug} storeName={store.name} suppliers={await listSuppliers(store.id)} today={seoulToday()} initialBook={initial} />
    </div>
  );
}
