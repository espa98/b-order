import "server-only";

// R-01의 표와 CSV가 같은 열·행을 쓴다. 집계는 DB 함수(security invoker)가 한다.
import { CHANNEL_LABELS, type OrderChannel } from "@/lib/orders/labels";
import { createClient } from "@/lib/supabase/server";
import type { Cell } from "./csv";
import type { Range } from "./period";

export const SALES_TABS = { period: "기간별", book: "도서별", channel: "경로별", supplier: "매입처별" } as const;
export type SalesTab = keyof typeof SALES_TABS;
export const parseSalesTab = (value: string | null | undefined): SalesTab =>
  value && value in SALES_TABS ? (value as SalesTab) : "period";

export type Summary = { sale_count: number; qty: number; sales_amount: number; refund_amount: number; net_amount: number };
export type Bucket = Summary & { bucket: string };
export type Column = { label: string; type: "text" | "count" | "won" | "percent" };
export type Report = { columns: Column[]; rows: Cell[][]; buckets?: Bucket[] };

function unwrapJson<T>({ data, error }: { data: unknown; error: { message: string } | null }): T {
  if (error) throw new Error(`판매 통계 조회 실패: ${error.message}`);
  return data as T;
}

export async function salesSummary(storeId: string, from: string, to: string) {
  const supabase = await createClient();
  return unwrapJson<Summary>(await supabase.rpc("sales_summary", { p_store: storeId, p_from: from, p_to: to }));
}

const column = (label: string, type: Column["type"] = "text"): Column => ({ label, type });

/** owner가 아니면 매입처 반품 열을 만들지 않는다(반품 전표는 대표만 본다) */
export async function salesReport(storeId: string, tab: SalesTab, range: Range, owner: boolean): Promise<Report> {
  const supabase = await createClient();
  const args = { p_store: storeId, p_from: range.from, p_to: range.to };

  if (tab === "period") {
    const buckets = unwrapJson<Bucket[]>(await supabase.rpc("sales_by_period", { ...args, p_unit: range.unit }));
    return {
      buckets,
      columns: [column(range.unit === "day" ? "날짜" : "월"), column("판매 건수", "count"), column("권수", "count"),
        column("매출", "won"), column("환불", "won"), column("순매출", "won")],
      rows: buckets.map((b) => [range.unit === "day" ? b.bucket : b.bucket.slice(0, 7), b.sale_count, b.qty,
        b.sales_amount, b.refund_amount, b.net_amount]),
    };
  }
  if (tab === "book") {
    type Row = { book_code: string; title: string; variant_label: string | null; qty: number; returned_qty: number; amount: number; margin: number | null };
    const rows = unwrapJson<Row[]>(await supabase.rpc("sales_by_book", args));
    return {
      columns: [column("도서 코드"), column("제목"), column("구분명"), column("판매 권수", "count"), column("반품 권수", "count"),
        column("매출", "won"), column("마진", "won")],
      rows: rows.map((r) => [r.book_code, r.title, r.variant_label, r.qty, r.returned_qty, r.amount, r.margin]),
    };
  }
  if (tab === "channel") {
    type Row = { channel: OrderChannel; sale_count: number; qty: number; amount: number };
    const rows = unwrapJson<Row[]>(await supabase.rpc("sales_by_channel", args));
    const total = rows.reduce((sum, r) => sum + r.sale_count, 0);
    return {
      columns: [column("경로"), column("주문 수", "count"), column("주문 비중", "percent"), column("권수", "count"), column("매출", "won")],
      rows: rows.map((r) => [CHANNEL_LABELS[r.channel], r.sale_count, Math.round((r.sale_count / total) * 1000) / 10, r.qty, r.amount]),
    };
  }
  type Row = { name: string; received_qty: number; received_amount: number; returned_qty: number; returned_amount: number };
  const rows = unwrapJson<Row[]>(await supabase.rpc("sales_by_supplier", args));
  return {
    columns: [column("매입처"), column("입고 수량", "count"), column("입고 금액", "won"),
      ...(owner ? [column("반품 수량", "count"), column("반품 금액", "won")] : [])],
    rows: rows.map((r) => [r.name, r.received_qty, r.received_amount, ...(owner ? [r.returned_qty, r.returned_amount] : [])]),
  };
}
