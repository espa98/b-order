// K-08 매입처 반품 (대표): 반품 처리 대기 · 반품 전표
import Link from "next/link";
import { BookCode } from "@/components/book-code";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { chipLinkClass, formatDay, Table } from "@/components/inventory/ui";
import { Button } from "@/components/ui/button";
import { formatWon } from "@/lib/format";
import { E_PERM } from "@/lib/stock/messages";
import { pendingReturns } from "@/lib/stock/returns";
import { unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { memberNames } from "@/lib/store/member-names";
import { createClient } from "@/lib/supabase/server";

export default async function SupplierReturnsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { store, role, writable } = await requireStoreContext((await params).slug);
  if (role !== "owner") return <p role="alert">{E_PERM}</p>;
  const tab = (await searchParams).tab === "slips" ? "slips" : "pending";
  const base = `/s/${store.slug}/supplier-returns`;

  return (
    <div className="flex flex-col gap-3">
      <PageTitle>매입처 반품</PageTitle>
      <nav aria-label="반품 탭" className="flex gap-2">
        {([["pending", "반품 처리 대기"], ["slips", "반품 전표"]] as const).map(([value, label]) => (
          <Link key={value} href={`${base}?tab=${value}`} aria-current={tab === value ? "page" : undefined} className={chipLinkClass(tab === value)}>
            {label}
          </Link>
        ))}
      </nav>
      {tab === "pending" ? <Pending storeId={store.id} base={base} writable={writable} /> : <Slips storeId={store.id} />}
    </div>
  );
}

async function Pending({ storeId, base, writable }: { storeId: string; base: string; writable: boolean }) {
  const items = await pendingReturns(storeId);
  if (items.length === 0) return <EmptyState message="반품 처리 대기 건이 없어요" />;
  const groups = new Map<string, typeof items>();
  for (const item of items) groups.set(item.supplierId, [...(groups.get(item.supplierId) ?? []), item]);

  return (
    <div className="flex flex-col gap-4">
      {[...groups].map(([supplierId, group]) => (
        <section key={supplierId} aria-label={group[0].supplierName} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">{group[0].supplierName} · {group.length}건</h2>
            {writable && (
              <Button asChild className="min-h-11"><Link href={`${base}/new?supplier=${supplierId}`}>반품 전표 만들기</Link></Button>
            )}
          </div>
          <Table label={`${group[0].supplierName} 대기`} head={["조정일", "도서", "수량", "처리자"]}>
            {group.map((i) => (
              <tr key={i.movementId}>
                <td>{formatDay(i.adjustedAt)}</td>
                <td><BookCode code={i.bookCode} variantLabel={i.variantLabel} /> {i.title}</td>
                <td className="text-right">{i.qty}</td>
                <td>{i.actorName}</td>
              </tr>
            ))}
          </Table>
        </section>
      ))}
    </div>
  );
}

async function Slips({ storeId }: { storeId: string }) {
  const supabase = await createClient();
  const slips = unwrap(
    await supabase.from("supplier_returns")
      .select("id, returned_at, memo, suppliers(name), actor_id, supplier_return_items(qty, unit_cost)")
      .eq("store_id", storeId)
      .order("returned_at", { ascending: false }).order("created_at", { ascending: false }).limit(100),
  );
  const names = await memberNames(storeId);
  if (slips.length === 0) return <EmptyState message="반품 전표가 없어요" />;

  return (
    <Table label="반품 전표" head={["반품일", "매입처", "품목 수", "수량", "금액", "처리자", "메모"]}>
      {slips.map((s) => (
        <tr key={s.id}>
          <td>{s.returned_at}</td>
          <td>{s.suppliers?.name ?? "-"}</td>
          <td className="text-right">{s.supplier_return_items.length}</td>
          <td className="text-right">{s.supplier_return_items.reduce((sum, i) => sum + i.qty, 0)}</td>
          <td className="text-right">{formatWon(s.supplier_return_items.reduce((sum, i) => sum + i.qty * (i.unit_cost ?? 0), 0))}</td>
          <td>{names.get(s.actor_id) ?? "-"}</td>
          <td className="max-w-48 truncate">{s.memo ?? ""}</td>
        </tr>
      ))}
    </Table>
  );
}
