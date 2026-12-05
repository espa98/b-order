// A-09 도서·재고 목록 (K-01)
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { linkClass, Table } from "@/components/inventory/ui";
import { SupportDenied } from "@/components/support/denied";
import { Pager } from "@/components/support/pager";
import { openSupport, pageNumber, pageRange } from "@/lib/admin/support";
import { formatWon } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export default async function SupportBooksPage({ params, searchParams }: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { storeId } = await params;
  if (!(await openSupport(storeId, "도서 목록"))) return <SupportDenied />;
  const page = pageNumber((await searchParams).page);
  const base = `/admin/support/${storeId}/books`;
  const supabase = await createClient();
  const { data, count, error } = await supabase.from("books")
    .select("id, book_code, variant_label, title, price, on_hand_qty, reserved_qty, available_qty, is_active", { count: "exact" })
    .eq("store_id", storeId).order("book_code").range(...pageRange(page));
  if (error) throw new Error(`도서 조회 실패: ${error.message}`);
  return (
    <div className="flex flex-col gap-3">
      <PageTitle>도서</PageTitle>
      {data.length === 0 ? <EmptyState message="도서가 없어요" /> : (
        <Table label="도서 목록" head={["도서 코드", "제목", "판매가", "보유", "예약", "가용", "상태"]}>
          {data.map((b) => (
            <tr key={b.id}>
              <td><Link href={`${base}/${b.id}`} prefetch={false} className={linkClass}>{b.book_code}</Link></td>
              <td>{b.title}{b.variant_label && ` (${b.variant_label})`}</td>
              <td>{formatWon(b.price)}</td>
              <td>{b.on_hand_qty}</td>
              <td>{b.reserved_qty}</td>
              <td>{b.available_qty}</td>
              <td>{b.is_active ? "판매" : "중지"}</td>
            </tr>
          ))}
        </Table>
      )}
      <Pager base={base} page={page} count={count} />
    </div>
  );
}
