// M-01 도서 선택 (F-BOOK-03). 클라이언트·서버 공용.
export type PickerBook = {
  id: string;
  bookCode: string;
  variantLabel: string | null;
  isbn13: string | null;
  title: string;
  price: number;
  /** 정가 (입고 단가 = 정가 × 매입율) */
  listPrice: number | null;
  onHand: number;
  available: number;
  safetyStock: number;
  lastCost: number | null;
  lastReceivedAt: string | null;
};

/** 0건: 없음, 1건: 창 없이 바로, 2건 이상: 선택 창 */
export function pickResult(books: PickerBook[]) {
  if (books.length === 0) return { kind: "none" } as const;
  if (books.length === 1) return { kind: "one", book: books[0] } as const;
  return { kind: "choose", books } as const;
}
