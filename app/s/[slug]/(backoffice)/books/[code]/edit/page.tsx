// K-02 도서 수정: 제목·저자·판매가·구분명·안전 재고·기본 매입처·태그·메모 (F-BOOK-02)
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/backoffice/pages";
import { BookEditForm } from "@/components/inventory/book-edit-form";
import { listSuppliers } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

export default async function EditBookPage({ params }: { params: Promise<{ slug: string; code: string }> }) {
  const { slug, code } = await params;
  const { store, writable } = await requireStoreContext(slug);
  const supabase = await createClient();
  const { data: book, error } = await supabase
    .from("books")
    .select("id, book_code, title, author, price, variant_label, safety_stock, default_supplier_id, tags, memo")
    .eq("store_id", store.id).eq("book_code", code).maybeSingle();
  if (error) throw new Error(`도서 조회 실패: ${error.message}`);
  if (!book) notFound();
  if (!writable) return <p role="alert">읽기 전용 상태라 저장할 수 없어요.</p>;

  // 비활성 매입처가 기본값이어도 선택 목록에서 사라지지 않게 한다
  const suppliers = (await listSuppliers(store.id, { activeOnly: false }))
    .filter((s) => s.is_active || s.id === book.default_supplier_id);

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>도서 수정</PageTitle>
      <p className="text-sm text-muted-foreground">{book.book_code} · {book.title}</p>
      <BookEditForm
        slug={store.slug}
        bookId={book.id}
        bookCode={book.book_code}
        suppliers={suppliers}
        values={{
          title: book.title,
          author: book.author ?? "",
          price: String(book.price),
          variant_label: book.variant_label ?? "",
          safety_stock: String(book.safety_stock),
          default_supplier_id: book.default_supplier_id ?? "",
          tags: book.tags.join(", "),
          memo: book.memo ?? "",
        }}
      />
    </div>
  );
}
