// K-04 입고 전표 목록 (입고일을 누르면 K-10 상세: 취소·다시 등록)
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { Field, linkClass, selectClass, Table } from "@/components/inventory/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon } from "@/lib/format";
import { listSuppliers, unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { memberNames } from "@/lib/store/member-names";
import { createClient } from "@/lib/supabase/server";

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function ReceiptsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ supplier?: string; from?: string; to?: string }>;
}) {
  const { store, writable } = await requireStoreContext((await params).slug);
  const { supplier = "", from = "", to = "" } = await searchParams;
  const base = `/s/${store.slug}`;
  const suppliers = await listSuppliers(store.id, { activeOnly: false });
  const supabase = await createClient();

  let request = supabase.from("receipts")
    .select("id, received_at, invoice_no, canceled_at, suppliers(name), actor_id, receipt_items(qty, unit_cost)")
    .eq("store_id", store.id);
  if (suppliers.some((s) => s.id === supplier)) request = request.eq("supplier_id", supplier);
  if (isDay(from)) request = request.gte("received_at", from);
  if (isDay(to)) request = request.lte("received_at", to);
  const receipts = unwrap(
    await request.order("received_at", { ascending: false }).order("created_at", { ascending: false }).limit(100),
  );
  const names = await memberNames(store.id);
  const newButton = writable && <Button asChild className="min-h-11"><Link href={`${base}/receipts/new`}>입고 등록</Link></Button>;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTitle>입고 전표</PageTitle>
        {newButton}
      </div>
      <form action={`${base}/receipts`} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <Field label="매입처" htmlFor="f-supplier">
          <select id="f-supplier" name="supplier" defaultValue={supplier} className={selectClass}>
            <option value="">전체</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="시작일" htmlFor="f-from"><Input id="f-from" type="date" name="from" defaultValue={from} /></Field>
        <Field label="종료일" htmlFor="f-to"><Input id="f-to" type="date" name="to" defaultValue={to} /></Field>
        <Button type="submit" variant="outline" className="min-h-11">조회</Button>
      </form>

      {receipts.length === 0 ? (
        <EmptyState message="입고 전표가 없어요" action={newButton} />
      ) : (
        <Table label="입고 전표" head={["입고일", "매입처", "명세서 번호", "품목 수", "수량 합계", "금액 합계", "처리자", "상태"]}>
          {receipts.map((r) => (
            <tr key={r.id} className={r.canceled_at ? "text-muted-foreground" : undefined}>
              <td><Link href={`${base}/receipts/${r.id}`} className={linkClass}>{r.received_at}</Link></td>
              <td>{r.suppliers?.name ?? "-"}</td>
              <td>{r.invoice_no ?? "-"}</td>
              <td className="text-right">{r.receipt_items.length}</td>
              <td className="text-right">{r.receipt_items.reduce((sum, i) => sum + i.qty, 0)}</td>
              <td className="text-right">{formatWon(r.receipt_items.reduce((sum, i) => sum + i.qty * (i.unit_cost ?? 0), 0))}</td>
              <td>{names.get(r.actor_id) ?? "-"}</td>
              <td>{r.canceled_at ? <Chip className="border">취소</Chip> : "입고"}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
