"use client";

import { useRef } from "react";
import { BookCode } from "@/components/book-code";
import { Modal } from "@/components/modal";
import { StockBadge } from "@/components/stock-badge";
import { formatWon } from "@/lib/format";
import type { PickerBook } from "@/lib/stock/picker";

/**
 * M-01 도서 선택 (F-BOOK-03). 입고·주문(7단계)·콘텐츠(8단계)가 함께 쓴다.
 * 부르는 쪽이 pickResult()가 "choose"일 때만 띄운다. ↑↓로 옮기고 Enter로 고른다.
 */
export function BookPicker({ books, onSelect, onClose }: {
  books: PickerBook[];
  onSelect: (book: PickerBook) => void;
  onClose: () => void;
}) {
  const list = useRef<HTMLUListElement>(null);

  function move(event: React.KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const buttons = [...(list.current?.querySelectorAll("button") ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = (at + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  }

  return (
    <Modal title="도서 선택" description="같은 책이 여러 건이에요. 하나를 골라 주세요." onClose={onClose}>
      <ul ref={list} onKeyDown={move} className="flex flex-col gap-2">
        {books.map((book, index) => (
          <li key={book.id}>
            <button
              type="button"
              data-autofocus={index === 0 ? true : undefined}
              onClick={() => onSelect(book)}
              className="flex min-h-11 w-full flex-col gap-1 rounded-lg border p-3 text-left text-sm hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <BookCode code={book.bookCode} variantLabel={book.variantLabel} />
                <span className="font-semibold">{formatWon(book.price)}</span>
              </span>
              <span className="break-keep">{book.title}</span>
              <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
                <span>보유 {book.onHand}</span>
                <StockBadge onHand={book.onHand} available={book.available} safetyStock={book.safetyStock} />
                <span>최근 입고 {book.lastReceivedAt ?? "-"}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
