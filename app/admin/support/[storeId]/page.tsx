// A-09 개요 (B-01에 해당)
import { PageTitle } from "@/components/backoffice/pages";
import { seoulToday } from "@/components/inventory/ui";
import { SupportDenied } from "@/components/support/denied";
import { openSupport } from "@/lib/admin/support";
import { formatWon } from "@/lib/format";
import { STATUS_LABELS, type OrderStatusValue } from "@/lib/orders/labels";
import { periodRange } from "@/lib/sales/period";
import { salesSummary } from "@/lib/sales/report";
import { createClient } from "@/lib/supabase/server";

const OPEN_STATUSES: OrderStatusValue[] = ["received", "confirmed", "awaiting_stock", "ready"];

export default async function SupportOverviewPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  if (!(await openSupport(storeId, "개요"))) return <SupportDenied />;
  const supabase = await createClient();
  const head = { count: "exact", head: true } as const;
  const month = periodRange({ period: "month" }, seoulToday());
  const [statuses, books, low, negative, customers, sales] = await Promise.all([
    Promise.all(OPEN_STATUSES.map((s) => supabase.from("orders").select("id", head).eq("store_id", storeId).eq("status", s))),
    supabase.from("books").select("id", head).eq("store_id", storeId).eq("is_active", true),
    supabase.from("books").select("id", head).eq("store_id", storeId).eq("is_active", true).eq("is_low_stock", true),
    supabase.from("books").select("id", head).eq("store_id", storeId).lt("on_hand_qty", 0),
    supabase.from("customers").select("id", head).eq("store_id", storeId).is("merged_into", null),
    salesSummary(storeId, month.from, month.to),
  ]);
  const items: [string, string][] = [
    ...OPEN_STATUSES.map((s, i): [string, string] => [`${STATUS_LABELS[s]} 주문`, `${statuses[i].count ?? 0}건`]),
    ["이번 달 순매출", formatWon(sales.net_amount)],
    ["활성 도서", `${books.count ?? 0}종`],
    ["재고 부족", `${low.count ?? 0}종`],
    ["미입고 판매", `${negative.count ?? 0}종`],
    ["고객", `${customers.count ?? 0}명`],
  ];
  return (
    <div className="flex flex-col gap-3">
      <PageTitle>개요</PageTitle>
      <ul aria-label="요약" className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {items.map(([label, value]) => (
          <li key={label} className="flex flex-col gap-1 rounded-xl border p-3">
            <span className="text-sm text-muted-foreground">{label}</span>
            <strong className="text-xl break-words">{value}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
