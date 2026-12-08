// K-09 매입처 반품 전표 등록 (대표)
import { PageTitle } from "@/components/backoffice/pages";
import { ReturnEditor } from "@/components/inventory/return-editor";
import { Field, selectClass, seoulToday } from "@/components/inventory/ui";
import { Button } from "@/components/ui/button";
import { E_PERM } from "@/lib/stock/messages";
import { lastCostsBySupplier, listSuppliers } from "@/lib/stock/queries";
import { pendingReturns } from "@/lib/stock/returns";
import { requireStoreContext } from "@/lib/store/context";

export default async function NewSupplierReturnPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ supplier?: string; movement?: string }>;
}) {
  const { store, role, writable } = await requireStoreContext((await params).slug);
  if (role !== "owner") return <p role="alert">{E_PERM}</p>;
  if (!writable) return <p role="alert">읽기 전용 상태라 저장할 수 없어요.</p>;
  const { supplier: supplierId = "", movement } = await searchParams;

  const suppliers = await listSuppliers(store.id, { activeOnly: false });
  const supplier = suppliers.find((s) => s.id === supplierId);
  let editor: React.ReactNode = null;
  if (supplier) {
    const pending = (await pendingReturns(store.id)).filter((p) => p.supplierId === supplier.id);
    const costs = await lastCostsBySupplier(store.id, supplier.id, pending.map((p) => p.bookId));
    editor = (
      <ReturnEditor
        key={supplier.id}
        slug={store.slug}
        supplier={supplier}
        today={seoulToday()}
        initialMovement={pending.some((p) => p.movementId === movement) ? movement : undefined}
        items={pending.map((p) => ({ ...p, lastCost: costs[p.bookId]?.cost ?? null }))}
      />
    );
  }

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <PageTitle>매입처 반품 전표 등록</PageTitle>
      <form action={`/s/${store.slug}/supplier-returns/new`} className="flex items-end gap-2">
        <Field label="매입처" htmlFor="return-supplier" className="flex-1">
          <select key={supplierId} id="return-supplier" name="supplier" defaultValue={supplier?.id ?? ""} className={selectClass} required>
            <option value="">선택</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Button type="submit" variant="outline" className="min-h-11">대기 건 보기</Button>
      </form>
      {editor}
    </div>
  );
}
