export type Cell = string | number | null | undefined;

/** 엑셀이 수식으로 실행하지 않게 글자 칸은 앞에 작은따옴표를 붙인다. 숫자(음수 환불 등)는 그대로. */
function cell(value: Cell) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** UTF-8 BOM + CRLF: 엑셀에서 한글이 깨지지 않는다 (F-SALE-01) */
export function toCsv(head: string[], rows: Cell[][]) {
  return `﻿${[head, ...rows].map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}
