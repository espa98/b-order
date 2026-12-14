// K-15 발주서 작성 (?from={발주서 id}면 그 내용으로 채운다)
import { PageTitle } from "@/components/backoffice/pages";
import { PurchaseOrderEditor } from "@/components/purchase/po-editor";
import { getPurchaseOrder, poLines } from "@/lib/purchase/queries";
import { listSuppliers } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";

export default async function NewPurchaseOrderPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const { store, writable } = await requireStoreContext((await params).slug);
  if (!writable) return <p role="alert">읽기 전용 상태라 저장할 수 없어요.</p>;
  const { from = "" } = await searchParams;
  const source = from ? await getPurchaseOrder(store.id, from) : null;
  const suppliers = await listSuppliers(store.id);

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>발주서 작성</PageTitle>
      {source && <p role="status" className="text-sm text-muted-foreground">{source.po_no} 내용을 채웠어요.</p>}
      <PurchaseOrderEditor
        slug={store.slug}
        suppliers={suppliers}
        draft={{
          poId: null,
          supplierId: suppliers.find((s) => s.id === source?.supplier_id)?.id ?? "",
          expectedAt: "",
          memo: source?.memo ?? "",
          lines: source ? await poLines(store.id, source.purchase_order_items) : [],
        }}
      />
    </div>
  );
}
