/** 검색어 판별 (F-LAND-02) */
export type SearchQuery =
  | { kind: "isbn"; isbn13: string }
  | { kind: "bookCode"; code: string }
  | { kind: "keyword"; text: string };

export const MAX_QUERY_LENGTH = 100;

export function isbn10To13(isbn10: string) {
  const body = `978${isbn10.slice(0, 9)}`;
  const sum = [...body].reduce((acc, digit, i) => acc + Number(digit) * (i % 2 ? 3 : 1), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

/** 도서 코드 형식은 멤버에게만 뜻이 있다. 방문자는 키워드로 검색한다. */
export function classifyQuery(raw: string, viewer: "visitor" | "member"): SearchQuery {
  const text = raw.trim();
  const compact = text.replace(/[\s-]/g, "");
  if (/^\d{13}$/.test(compact)) return { kind: "isbn", isbn13: compact };
  if (/^\d{9}[\dXx]$/.test(compact)) return { kind: "isbn", isbn13: isbn10To13(compact) };
  if (viewer === "member" && /^[A-Za-z]{1,4}-[Bb]\d+$/.test(text)) return { kind: "bookCode", code: text.toUpperCase() };
  return { kind: "keyword", text };
}
