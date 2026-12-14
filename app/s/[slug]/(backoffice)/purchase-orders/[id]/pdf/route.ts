// 발주서 PDF (F-BOOK-12). 그 서점 멤버만. ?download=1이면 내려받기, 아니면 브라우저에서 열어 인쇄한다.
import { PRINTABLE } from "@/lib/purchase/labels";
import { buildPurchaseOrderPdf } from "@/lib/purchase/pdf";
import { getPurchaseOrder, issuerInfo } from "@/lib/purchase/queries";
import { getStoreContext } from "@/lib/store/context";
import { memberNames } from "@/lib/store/member-names";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const context = await getStoreContext(slug);
  if (!context) return new Response("로그인이 필요합니다.", { status: 401 });
  const order = await getPurchaseOrder(context.store.id, id);
  if (!order || !order.suppliers || !order.ordered_at || !PRINTABLE.includes(order.status)) {
    return new Response("찾을 수 없는 항목입니다.", { status: 404 });
  }
  const [store, names] = await Promise.all([issuerInfo(context.store.id), memberNames(context.store.id)]);

  const pdf = await buildPurchaseOrderPdf({
    poNo: order.po_no,
    orderedAt: order.ordered_at,
    expectedAt: order.expected_at,
    memo: order.memo,
    author: names.get(order.created_by) ?? "-",
    supplier: { ...order.suppliers, partnerCode: order.suppliers.partner_code },
    store: {
      ...store, businessName: store.business_name, businessNo: store.business_no,
      representativeName: store.representative_name, businessType: store.business_type, businessItem: store.business_item,
    },
    items: order.purchase_order_items.map((i) => ({
      isbn: i.books?.isbn13 ?? null, title: i.books?.title ?? "", listPrice: i.list_price, qty: i.qty, memo: i.memo,
    })),
  });

  const name = `발주서_${order.po_no}_${order.suppliers.name.replace(/[\\/:*?"<>|]/g, "_")}.pdf`;
  const disposition = new URL(request.url).searchParams.has("download") ? "attachment" : "inline";
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="purchase-order.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
