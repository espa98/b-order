// R-01 판매 통계 (F-SALE-01)
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { chipLinkClass, Field, seoulToday, Table } from "@/components/inventory/ui";
import { BarChart } from "@/components/sales/bar-chart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon } from "@/lib/format";
import type { Cell } from "@/lib/sales/csv";
import { PERIODS, periodRange } from "@/lib/sales/period";
import { parseSalesTab, SALES_TABS, salesReport, salesSummary, type Column } from "@/lib/sales/report";
import { requireStoreContext } from "@/lib/store/context";

type Search = { tab?: string; period?: string; from?: string; to?: string };

function formatCell(value: Cell, type: Column["type"]) {
  if (value === null || value === undefined || value === "") return "-";
  if (type === "won") return formatWon(Number(value));
  if (type === "count") return Number(value).toLocaleString("ko-KR");
  if (type === "percent") return `${value}%`;
  return value;
}

export default async function SalesPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Search>;
}) {
  const { store, role } = await requireStoreContext((await params).slug);
  const search = await searchParams;
  const tab = parseSalesTab(search.tab);
  const range = periodRange(search, seoulToday());
  const base = `/s/${store.slug}/sales`;
  const [summary, report] = await Promise.all([
    salesSummary(store.id, range.from, range.to),
    salesReport(store.id, tab, range, role === "owner"),
  ]);

  const query = (patch: Search) => {
    const next = { tab, period: range.period, ...(range.period === "custom" ? { from: range.from, to: range.to } : {}), ...patch };
    return new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]).toString();
  };
  const empty = tab === "period"
    ? summary.sale_count === 0 && summary.refund_amount === 0
    : report.rows.length === 0;
  const cards = [
    ["판매 건수", `${summary.sale_count.toLocaleString("ko-KR")}건`],
    ["권수", `${summary.qty.toLocaleString("ko-KR")}권`],
    ["매출", formatWon(summary.sales_amount)],
    ["환불", formatWon(summary.refund_amount)],
    ["순매출", formatWon(summary.net_amount)],
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTitle>판매 통계</PageTitle>
        <Button asChild variant="outline" className="min-h-11">
          <a href={`${base}/export?${query({})}`} download>CSV 내려받기</a>
        </Button>
      </div>

      <nav aria-label="기간" className="flex flex-wrap gap-2">
        {Object.entries(PERIODS).map(([value, label]) => (
          <Link key={value} href={`${base}?${query({ period: value, from: "", to: "" })}`} aria-current={range.period === value ? "true" : undefined} className={chipLinkClass(range.period === value)}>
            {label}
          </Link>
        ))}
      </nav>
      {range.period === "custom" ? (
        <form action={base} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input type="hidden" name="tab" value={tab} />
          <input type="hidden" name="period" value="custom" />
          <Field label="시작일" htmlFor="r-from"><Input key={range.from} id="r-from" name="from" type="date" defaultValue={range.from} /></Field>
          <Field label="종료일" htmlFor="r-to"><Input key={range.to} id="r-to" name="to" type="date" defaultValue={range.to} /></Field>
          <Button type="submit" variant="outline" className="min-h-11">조회</Button>
        </form>
      ) : null}
      <p className="text-sm text-muted-foreground">{range.from} ~ {range.to}</p>

      <dl aria-label="합계" className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {cards.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-1 rounded-xl border p-3">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-lg font-bold break-words">{value}</dd>
          </div>
        ))}
      </dl>

      <nav aria-label="통계 탭" className="flex gap-2 overflow-x-auto pb-1">
        {Object.entries(SALES_TABS).map(([value, label]) => (
          <Link key={value} href={`${base}?${query({ tab: value })}`} aria-current={tab === value ? "page" : undefined} className={chipLinkClass(tab === value)}>
            {label}
          </Link>
        ))}
      </nav>

      {tab === "book" && <p className="text-sm text-muted-foreground">매출·마진은 환불 전 금액이에요. 마진은 평균 매입가가 있는 도서만 보여 줘요.</p>}
      {empty ? (
        <EmptyState message="이 기간에는 데이터가 없어요" />
      ) : (
        <>
          {report.buckets && (
            <BarChart
              label={range.unit === "day" ? "일별 순매출" : "월별 순매출"}
              points={report.buckets.map((b) => ({ name: range.unit === "day" ? b.bucket : b.bucket.slice(0, 7), value: b.net_amount }))}
            />
          )}
          <Table label={`${SALES_TABS[tab]} 표`} head={report.columns.map((c) => c.label)}>
            {report.rows.map((row, i) => (
              <tr key={i}>
                {row.map((value, j) => (
                  <td key={j} className={report.columns[j].type === "text" ? undefined : "text-right"}>
                    {formatCell(value, report.columns[j].type)}
                  </td>
                ))}
              </tr>
            ))}
          </Table>
        </>
      )}
    </div>
  );
}
