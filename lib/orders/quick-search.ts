/** 상단 빠른 검색어 판별 (화면구조 3.2) */
export type QuickQuery =
  | { kind: "orderNo"; value: string }
  | { kind: "bookCode"; value: string }
  | { kind: "isbn"; value: string }
  | { kind: "phone4"; value: string }
  | { kind: "text"; value: string };

export function classifyQuick(raw: string): QuickQuery {
  const text = raw.trim();
  const upper = text.toUpperCase();
  const digits = text.replace(/[\s-]/g, "");
  if (/^[A-Z]{1,4}-\d{6}-\d+$/.test(upper)) return { kind: "orderNo", value: upper };
  if (/^[A-Z]{1,4}-B\d+$/.test(upper)) return { kind: "bookCode", value: upper };
  if (/^\d{13}$/.test(digits)) return { kind: "isbn", value: digits };
  if (/^\d{4}$/.test(text)) return { kind: "phone4", value: text };
  return { kind: "text", value: text };
}
