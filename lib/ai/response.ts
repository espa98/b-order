import type { MemberBook, VisitorBook } from "@/lib/books/types";

type Common = { ok: true; chips: string[]; suggestions: string[]; reasons: string[] };

/** AI 검색 응답. 방문자 쪽 타입에는 판매가·재고가 없다. reasons[i]는 books[i]의 추천 이유. */
export type AiSearchResponse =
  | (Common & { viewer: "visitor"; books: VisitorBook[] })
  | (Common & { viewer: "member"; books: MemberBook[]; target: { slug: string; writable: boolean } });
