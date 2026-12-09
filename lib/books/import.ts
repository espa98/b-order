// CSV 도서 일괄 등록: 파일 해석. 열은 ISBN(필수)과 재고수량(선택, 입고 정리 화면의 기본값).
import { isbn10To13 } from "./query";

export const MAX_IMPORT_ROWS = 200;

export type ParsedRow = { line: number; isbn13: string | null; qty: number; error?: string };

/** 쉼표·세미콜론·탭 구분, 큰따옴표 인용. 빈 줄은 건너뛴다. */
export function splitCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const firstLine = source.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const HEADER_ISBN = /isbn/i;
const HEADER_QTY = /재고|수량|qty/i;

export function normalizeIsbn(raw: string): { isbn13: string } | { error: string } {
  const value = raw.trim();
  // 엑셀이 긴 숫자를 9.79E+12 같은 지수 형식으로 바꿔 저장한 경우
  if (/^\d(\.\d+)?e\+?\d+$/i.test(value)) return { error: "ISBN이 지수 형식이에요. 엑셀에서 열 서식을 텍스트로 바꿔 주세요." };
  const compact = value.replace(/[\s-]/g, "");
  if (/^\d{13}$/.test(compact)) return { isbn13: compact };
  if (/^\d{9}[\dXx]$/.test(compact)) return { isbn13: isbn10To13(compact) };
  return { error: "ISBN 형식이 아니에요." };
}

export function parseImportCsv(text: string): { rows: ParsedRow[]; error?: string } {
  const table = splitCsv(text);
  if (table.length === 0) return { rows: [], error: "파일에 내용이 없어요." };

  // 첫 줄이 숫자로 시작하지 않으면 머리글로 본다
  const header = !/^\s*\d/.test(table[0][0] ?? "") ? table[0] : null;
  let isbnCol = 0;
  let qtyCol = 1;
  if (header) {
    const foundIsbn = header.findIndex((h) => HEADER_ISBN.test(h));
    const foundQty = header.findIndex((h) => HEADER_QTY.test(h));
    if (foundIsbn >= 0) isbnCol = foundIsbn;
    if (foundQty >= 0) qtyCol = foundQty;
  }
  const body = header ? table.slice(1) : table;
  if (body.length === 0) return { rows: [], error: "도서 줄이 없어요." };
  if (body.length > MAX_IMPORT_ROWS) return { rows: [], error: `한 번에 ${MAX_IMPORT_ROWS}건까지 올릴 수 있어요.` };

  const offset = header ? 2 : 1;
  const rows = body.map((cells, i): ParsedRow => {
    const line = i + offset;
    const isbn = normalizeIsbn(cells[isbnCol] ?? "");
    const qtyText = (cells[qtyCol] ?? "").trim().replace(/,/g, "");
    if ("error" in isbn) return { line, isbn13: null, qty: 0, error: isbn.error };
    if (qtyText && !/^\d+$/.test(qtyText)) return { line, isbn13: isbn.isbn13, qty: 0, error: "재고수량은 0 이상의 정수로 넣어 주세요." };
    const qty = qtyText ? Number(qtyText) : 0;
    if (qty > 100000) return { line, isbn13: isbn.isbn13, qty: 0, error: "재고수량이 너무 커요." };
    return { line, isbn13: isbn.isbn13, qty };
  });
  return { rows };
}

/** 내려받는 양식 파일 (UTF-8 BOM: 엑셀에서 한글이 깨지지 않게) */
export const IMPORT_TEMPLATE = "\uFEFFISBN,재고수량\r\n9788966260959,3\r\n";

/** 파일 바이트를 글로. UTF-8이 아니면 한글 엑셀의 기본 저장(CP949)으로 읽는다. */
export function decodeCsv(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("euc-kr").decode(bytes);
  }
}
