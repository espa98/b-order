// A-09 입고·매입처 반품 (K-04, K-08)
import { PageTitle } from "@/components/backoffice/pages";
import { formatDay, Table } from "@/components/inventory/ui";
import { SupportDenied } from "@/components/support/denied";
import { openSupport } from "@/lib/admin/support";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

type Items = { qty: number; unit_cost: number | null }[];
const total = (items: Items) => `${items.reduce((sum, i) => sum + i.qty, 0)}권`;

export default async function SupportReceiptsPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  if (!(await openSupport(storeId, "입고·반품"))) return <SupportDenied />;
  const supabase = await createClient();
  const [receipts, returns] = await Promise.all([
    supabase.from("receipts").select("id, received_at, invoice_no, canceled_at, suppliers(name), receipt_items(qty, unit_cost)")
      .eq("store_id", storeId).order("received_at", { ascending: false }).limit(100).then(unwrap),
    supabase.from("supplier_returns").select("id, returned_at, memo, suppliers(name), supplier_return_items(qty, unit_cost)")
      .eq("store_id", storeId).order("returned_at", { ascending: false }).limit(100).then(unwrap),
  ]);
  return (
    <div className="flex flex-col gap-3">
      <PageTitle>입고·반품</PageTitle>
      <h2 className="font-semibold">입고 (최근 100건)</h2>
      <Table label="입고 전표" head={["입고일", "매입처", "전표 번호", "수량"]}>
        {receipts.map((r) => (
          <tr key={r.id}><td>{formatDay(r.received_at)}</td><td>{r.suppliers?.name}</td><td>{r.invoice_no ?? "-"}</td><td>{total(r.receipt_items)}{r.canceled_at ? " (취소)" : ""}</td></tr>
        ))}
      </Table>
      <h2 className="font-semibold">매입처 반품 (최근 100건)</h2>
      <Table label="반품 전표" head={["반품일", "매입처", "수량", "메모"]}>
        {returns.map((r) => (
          <tr key={r.id}><td>{formatDay(r.returned_at)}</td><td>{r.suppliers?.name}</td><td>{total(r.supplier_return_items)}</td><td>{r.memo ?? ""}</td></tr>
        ))}
      </Table>
    </div>
  );
}
