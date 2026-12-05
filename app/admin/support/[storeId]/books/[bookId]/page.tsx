// A-09 도서 상세와 재고 이력 (K-03)
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageTitle } from "@/components/backoffice/pages";
import { formatDateTime, Table } from "@/components/inventory/ui";
import { SupportDenied } from "@/components/support/denied";
import { openSupport } from "@/lib/admin/support";
import { formatWon } from "@/lib/format";
import { ADJUST_REASONS, MOVEMENT_LABELS } from "@/lib/stock/messages";
import { unwrap } from "@/lib/stock/queries";
import { memberNames } from "@/lib/store/member-names";
import { createClient } from "@/lib/supabase/server";

export default async function SupportBookPage({ params }: { params: Promise<{ storeId: string; bookId: string }> }) {
  const { storeId, bookId } = await params;
  if (!(await openSupport(storeId, "도서 상세"))) return <SupportDenied />;
  if (!z.uuid().safeParse(bookId).success) notFound();
  const supabase = await createClient();
  const { data: book, error } = await supabase.from("books")
    .select("book_code, title, author, isbn13, price, on_hand_qty, reserved_qty, memo")
    .eq("store_id", storeId).eq("id", bookId).maybeSingle();
  if (error) throw new Error(`도서 조회 실패: ${error.message}`);
  if (!book) notFound();
  const [moves, names] = await Promise.all([
    supabase.from("stock_movements").select("id, type, qty_delta, on_hand_after, adjust_reason, memo, actor_id, created_at")
      .eq("store_id", storeId).eq("book_id", bookId).order("created_at", { ascending: false }).limit(100).then(unwrap),
    memberNames(storeId),
  ]);
  return (
    <div className="flex flex-col gap-3">
      <PageTitle>{book.title}</PageTitle>
      <p className="text-sm">{book.book_code} · {book.author ?? "-"} · ISBN {book.isbn13 ?? "-"}</p>
      <p className="text-sm">판매가 {formatWon(book.price)} · 보유 {book.on_hand_qty} · 예약 {book.reserved_qty}</p>
      {book.memo && <p className="text-sm break-words">메모: {book.memo}</p>}
      <Table label="재고 이력" head={["시각", "종류", "증감", "보유", "내용", "처리자"]}>
        {moves.map((m) => (
          <tr key={m.id}>
            <td>{formatDateTime(m.created_at)}</td>
            <td>{MOVEMENT_LABELS[m.type]}</td>
            <td>{m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta}</td>
            <td>{m.on_hand_after}</td>
            <td>{[m.adjust_reason && ADJUST_REASONS[m.adjust_reason], m.memo].filter(Boolean).join(" · ")}</td>
            <td>{names.get(m.actor_id) ?? "-"}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
