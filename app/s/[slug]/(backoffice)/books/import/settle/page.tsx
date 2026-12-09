// K-12 입고 정리 (CSV로 등록한 도서의 매입처·매입율·수량 → 입고 전표)
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { ImportSettle } from "@/components/inventory/import-settle";
import { seoulToday } from "@/components/inventory/ui";
import { Button } from "@/components/ui/button";
import { pendingImportBooks } from "@/lib/books/import-queries";
import { listSuppliers } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";

export default async function ImportSettlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { store, writable } = await requireStoreContext((await params).slug);
  if (!writable) return <p role="alert">읽기 전용 상태라 저장할 수 없어요.</p>;
  const [books, suppliers] = await Promise.all([pendingImportBooks(store.id), listSuppliers(store.id)]);

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>입고 정리</PageTitle>
      {books.length === 0 ? (
        <EmptyState
          message="입고를 정리할 도서가 없어요"
          action={<Button asChild className="min-h-11"><Link href={`/s/${store.slug}/books/import`}>CSV로 도서 등록</Link></Button>}
        />
      ) : (
        <ImportSettle slug={store.slug} books={books} suppliers={suppliers} today={seoulToday()} />
      )}
    </div>
  );
}
