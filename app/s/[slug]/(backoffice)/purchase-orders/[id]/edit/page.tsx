// K-15 작성 중 발주서 수정
import { notFound, redirect } from "next/navigation";
import { PageTitle } from "@/components/backoffice/pages";
import { PurchaseOrderEditor } from "@/components/purchase/po-editor";
import { getPurchaseOrder, poLines } from "@/lib/purchase/queries";
import { listSuppliers } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";

export default async function EditPurchaseOrderPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { store, writable } = await requireStoreContext(slug);
  const order = await getPurchaseOrder(store.id, id);
  if (!order) notFound();
  if (order.status !== "draft") redirect(`/s/${store.slug}/purchase-orders/${order.id}`);
  if (!writable) return <p role="alert">읽기 전용 상태라 저장할 수 없어요.</p>;

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>발주서 수정</PageTitle>
      <p className="text-sm text-muted-foreground">{order.po_no}</p>
      <PurchaseOrderEditor
        slug={store.slug}
        suppliers={await listSuppliers(store.id)}
        draft={{
          poId: order.id,
          supplierId: order.supplier_id,
          expectedAt: order.expected_at ?? "",
          memo: order.memo ?? "",
          lines: await poLines(store.id, order.purchase_order_items),
        }}
      />
    </div>
  );
}
