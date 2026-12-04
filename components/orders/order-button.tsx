"use client";

// 랜딩(L-01~L-04)의 [주문]·[콘텐츠]. 서점 도서가 여러 건이면 M-01을 먼저 띄운다 (F-LAND-05).
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { findStoreBooks } from "@/app/actions/stock";
import { BookPicker } from "@/components/book-picker";
import { Button } from "@/components/ui/button";
import type { PickerBook } from "@/lib/stock/picker";

export function OrderButton({ slug, bookCodes, isbn13, label = "주문", className = "min-h-11 min-w-16", to = "orders", variant }: {
  slug: string;
  /** 이 책의 서점 도서 코드들. 없으면 간이 등록부터 */
  bookCodes: string[];
  isbn13: string | null;
  label?: string;
  className?: string;
  to?: "orders" | "contents";
  variant?: "outline";
}) {
  const router = useRouter();
  const [choices, setChoices] = useState<PickerBook[]>([]);
  const [pending, start] = useTransition();
  const go = (query: string) => router.push(`/s/${slug}/${to}/new${query}`);

  function order() {
    if (bookCodes.length === 1) return go(`?book=${bookCodes[0]}`);
    if (bookCodes.length === 0) return go(isbn13 ? `?isbn=${isbn13}` : "");
    start(async () => setChoices(await findStoreBooks(slug, isbn13 ?? bookCodes[0])));
  }

  return (
    <>
      <Button type="button" variant={variant} className={className} disabled={pending} onClick={order}>{label}</Button>
      {choices.length > 0 && (
        <BookPicker books={choices} onSelect={(b) => go(`?book=${b.bookCode}`)} onClose={() => setChoices([])} />
      )}
    </>
  );
}
