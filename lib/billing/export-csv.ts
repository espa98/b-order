// 전체 데이터 내보내기(E-05): CSV 문자열 만들기. 열 순서와 머리글은 여기서 정한다.
export type ExportKind = "books" | "orders" | "customers" | "sales" | "receipts" | "supplier_returns" | "purchase_orders";

type Column = [key: string, header: string];

export const EXPORT_FILES: Record<ExportKind, { file: string; columns: Column[] }> = {
  books: { file: "도서.csv", columns: [
    ["book_code", "도서코드"], ["isbn13", "ISBN"], ["variant_label", "구분명"], ["title", "제목"], ["author", "저자"],
    ["publisher", "출판사"], ["list_price", "정가"], ["price", "판매가"], ["avg_cost", "평균매입가"], ["last_cost", "최근매입가"],
    ["on_hand_qty", "보유"], ["reserved_qty", "예약"], ["available_qty", "가용"], ["safety_stock", "안전재고"],
    ["supplier", "기본매입처"], ["tags", "태그"], ["memo", "메모"], ["is_active", "판매중"], ["created_at", "등록일시"],
  ] },
  orders: { file: "주문.csv", columns: [
    ["order_no", "주문번호"], ["status", "상태"], ["channel", "접수경로"], ["customer", "고객"], ["phone", "연락처"],
    ["created_at", "접수일시"], ["ready_at", "수령가능일시"], ["completed_at", "완료일시"], ["canceled_at", "취소일시"],
    ["cancel_reason", "취소사유"], ["total_amount", "주문금액"], ["memo", "메모"], ["book_code", "도서코드"],
    ["title", "제목"], ["quantity", "수량"], ["unit_price", "단가"], ["reserved_qty", "예약수량"],
  ] },
  customers: { file: "고객.csv", columns: [
    ["name", "이름"], ["phone", "연락처"], ["email", "이메일"], ["favorite_genres", "선호장르"], ["memo", "메모"],
    ["marketing_opt_in", "마케팅동의"], ["total_orders", "누적주문"], ["total_amount", "누적금액"],
    ["last_order_at", "최근주문"], ["merged", "병합됨"], ["created_at", "등록일시"],
  ] },
  sales: { file: "판매.csv", columns: [
    ["order_no", "주문번호"], ["customer", "고객"], ["amount", "판매금액"], ["paid_amount", "받은금액"],
    ["payment_method", "결제수단"], ["sold_at", "판매일시"], ["presale", "입고전판매"],
    ["returned_qty", "반품수량"], ["refund_amount", "환불금액"],
  ] },
  receipts: { file: "입고.csv", columns: [
    ["received_at", "입고일"], ["supplier", "매입처"], ["invoice_no", "거래명세서"], ["memo", "메모"],
    ["book_code", "도서코드"], ["title", "제목"], ["qty", "수량"], ["list_price", "정가"],
    ["purchase_rate", "매입율"], ["unit_cost", "단가"], ["canceled_at", "취소일시"], ["cancel_reason", "취소사유"],
  ] },
  supplier_returns: { file: "매입처반품.csv", columns: [
    ["returned_at", "반품일"], ["supplier", "매입처"], ["memo", "메모"],
    ["book_code", "도서코드"], ["title", "제목"], ["qty", "수량"], ["unit_cost", "매입가"],
  ] },
  purchase_orders: { file: "발주.csv", columns: [
    ["po_no", "발주번호"], ["status", "상태"], ["supplier", "매입처"], ["ordered_at", "발주일"], ["expected_at", "입고희망일"],
    ["memo", "요청메모"], ["canceled_at", "취소일시"], ["cancel_reason", "취소사유"], ["book_code", "도서코드"],
    ["isbn13", "ISBN"], ["title", "제목"], ["list_price", "정가"], ["qty", "발주수량"], ["item_memo", "항목메모"],
  ] },
};

/** 수식으로 읽히는 시작 글자(= + - @)는 앞에 '를 붙인다(스프레드시트 수식 삽입 방지). 숫자·날짜는 그대로. */
function cell(value: unknown) {
  if (value === null || value === undefined) return "";
  let text = typeof value === "boolean" ? (value ? "Y" : "N") : String(value);
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** 엑셀에서 한글이 깨지지 않도록 BOM을 붙인다 */
export function toCsv(kind: ExportKind, rows: Record<string, unknown>[]) {
  const { columns } = EXPORT_FILES[kind];
  const lines = [columns.map(([, header]) => header).join(","), ...rows.map((row) => columns.map(([key]) => cell(row[key])).join(","))];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
