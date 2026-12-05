// R-01 [CSV 내려받기]: 지금 탭·기간 그대로. 멤버만(RLS도 같이 막는다).
import { seoulToday } from "@/components/inventory/ui";
import { E_NOTFOUND } from "@/lib/messages";
import { toCsv } from "@/lib/sales/csv";
import { periodRange } from "@/lib/sales/period";
import { parseSalesTab, SALES_TABS, salesReport } from "@/lib/sales/report";
import { getStoreContext } from "@/lib/store/context";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const context = await getStoreContext((await params).slug);
  if (!context) return new Response(E_NOTFOUND, { status: 404 });

  const search = Object.fromEntries(new URL(request.url).searchParams);
  const tab = parseSalesTab(search.tab);
  const range = periodRange(search, seoulToday());
  const report = await salesReport(context.store.id, tab, range, context.role === "owner");
  const head = report.columns.map((c) => (c.type === "percent" ? `${c.label}(%)` : c.label));
  const filename = `판매통계_${SALES_TABS[tab]}_${range.from}_${range.to}.csv`;

  return new Response(toCsv(head, report.rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sales-${tab}.csv"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
