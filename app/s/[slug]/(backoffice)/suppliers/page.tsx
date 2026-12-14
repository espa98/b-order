// K-07 매입처
import { PageTitle } from "@/components/backoffice/pages";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { ActiveToggle } from "@/components/inventory/active-toggle";
import { SupplierButton } from "@/components/inventory/supplier-form";
import { seoulToday, Table } from "@/components/inventory/ui";
import { formatBusinessNo } from "@/lib/billing/business";
import { formatWon } from "@/lib/format";
import { unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

type Item = { qty: number; unit_cost: number | null };

const summarize = (items: Item[]) => ({
  qty: items.reduce((sum, i) => sum + i.qty, 0),
  amount: items.reduce((sum, i) => sum + i.qty * (i.unit_cost ?? 0), 0),
});

export default async function SuppliersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { store, role, writable } = await requireStoreContext((await params).slug);
  const owner = role === "owner";
  const supabase = await createClient();
  const monthStart = `${seoulToday().slice(0, 7)}-01`;

  const [suppliers, receipts, returns] = await Promise.all([
    supabase.from("suppliers")
      .select("id, name, kind, contact, phone, fax, email, business_no, partner_code, address, memo, is_active, receipts(received_at), supplier_returns(returned_at)")
      .eq("store_id", store.id)
      .order("name")
      .is("receipts.canceled_at", null)
      .order("received_at", { referencedTable: "receipts", ascending: false })
      .limit(1, { referencedTable: "receipts" })
      .order("returned_at", { referencedTable: "supplier_returns", ascending: false })
      .limit(1, { referencedTable: "supplier_returns" })
      .then(unwrap),
    supabase.from("receipts").select("supplier_id, receipt_items(qty, unit_cost)")
      .eq("store_id", store.id).is("canceled_at", null).gte("received_at", monthStart).then(unwrap),
    // 반품 전표는 대표만 읽는다(RLS). 직원에게는 열을 아예 그리지 않는다.
    supabase.from("supplier_returns").select("supplier_id, supplier_return_items(qty, unit_cost)")
      .eq("store_id", store.id).gte("returned_at", monthStart).then(unwrap),
  ]);
  const amount = (v: { qty: number; amount: number }) => `${v.qty}권 · ${formatWon(v.amount)}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTitle>매입처</PageTitle>
        {writable && <SupplierButton slug={store.slug} label="+ 매입처 등록" />}
      </div>
      {suppliers.length === 0 ? (
        <EmptyState message="아직 매입처가 없어요" />
      ) : (
        <Table
          label="매입처"
          head={["이름", "유형", "담당자·연락처", "팩스", "이번 달 입고", ...(owner ? ["이번 달 반품"] : []), "최근 거래일", "관리"]}
        >
          {suppliers.map((s) => {
            const last = [s.receipts[0]?.received_at, s.supplier_returns[0]?.returned_at].filter(Boolean).sort().at(-1);
            return (
              <tr key={s.id}>
                <td>
                  {s.name} {!s.is_active && <Chip className="border">비활성</Chip>}
                </td>
                <td>{s.kind ?? "-"}</td>
                <td>{[s.contact, s.phone].filter(Boolean).join(" · ") || "-"}</td>
                <td>{s.fax ?? "-"}</td>
                <td className="text-right">
                  {amount(summarize(receipts.filter((r) => r.supplier_id === s.id).flatMap((r) => r.receipt_items)))}
                </td>
                {owner && (
                  <td className="text-right">
                    {amount(summarize(returns.filter((r) => r.supplier_id === s.id).flatMap((r) => r.supplier_return_items)))}
                  </td>
                )}
                <td>{last ?? "-"}</td>
                <td>
                  {writable && (
                    <span className="flex gap-2">
                      <SupplierButton
                        slug={store.slug}
                        label="수정"
                        supplierId={s.id}
                        values={{
                          name: s.name, kind: s.kind ?? "", contact: s.contact ?? "", phone: s.phone ?? "", memo: s.memo ?? "",
                          fax: s.fax ?? "", email: s.email ?? "", business_no: formatBusinessNo(s.business_no ?? ""),
                          partner_code: s.partner_code ?? "", address: s.address ?? "",
                        }}
                      />
                      {owner && <ActiveToggle slug={store.slug} kind="supplier" id={s.id} name={s.name} active={s.is_active} />}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      )}
    </div>
  );
}
