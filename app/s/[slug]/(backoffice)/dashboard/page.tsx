// B-01 대시보드 (F-STORE-01). 숫자는 O-01·R-01과 같은 함수·조건이라 [전체 보기] 건수와 일치한다.
import Link from "next/link";
import { BookCode } from "@/components/book-code";
import { Chip } from "@/components/chip";
import { PageTitle } from "@/components/backoffice/pages";
import { SetupChecklist } from "@/components/setup-checklist";
import { formatDay, linkClass, seoulToday } from "@/components/inventory/ui";
import { StockBadge } from "@/components/stock-badge";
import { Button } from "@/components/ui/button";
import { TransferBanner } from "@/components/transfer-banner";
import { formatWon } from "@/lib/format";
import { STATUS_LABELS, type OrderStatusValue } from "@/lib/orders/labels";
import { bookSummary, readyDayCount } from "@/lib/orders/message";
import { applyOrderFilter, type OrderFilter } from "@/lib/orders/list-filter";
import { currentUserId } from "@/lib/orders/queries";
import { periodRange } from "@/lib/sales/period";
import { salesSummary } from "@/lib/sales/report";
import { unwrap } from "@/lib/stock/queries";
import { pendingReturns } from "@/lib/stock/returns";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

const LIMIT = 5;
const BOOK_COLUMNS = "id, book_code, variant_label, title, on_hand_qty, available_qty, safety_stock, negative_since";

export default async function DashboardPage({ params }: { params: Promise<{ slug: string }> }) {
  const context = await requireStoreContext((await params).slug);
  const { store, role } = context;
  const base = `/s/${store.slug}`;
  const today = seoulToday();
  const supabase = await createClient();
  const myId = await currentUserId();

  const orderCount = async (filter: OrderFilter, status?: OrderStatusValue) => {
    let request = supabase.rpc("search_orders", { p_store: store.id, p_query: "" }, { count: "exact", head: true }).select("id");
    request = applyOrderFilter(request, filter, myId);
    if (status) request = request.eq("status", status);
    const { count, error } = await request;
    if (error) throw new Error(`주문 건수 조회 실패: ${error.message}`);
    return count ?? 0;
  };
  const statuses = ["received", "confirmed", "awaiting_stock", "ready"] as const;
  const month = periodRange({ period: "month" }, today);
  const week = periodRange({ period: "week" }, today);
  const books = () => supabase.from("books").select(BOOK_COLUMNS, { count: "exact" }).eq("store_id", store.id).eq("is_active", true);

  const [todayCount, byStatus, overdueCount, monthSales, weekSales, overdue, low, needsReceipt, returns] = await Promise.all([
    orderCount({ from: today, to: today }),
    Promise.all(statuses.map((s) => orderCount({}, s))),
    orderCount({ overdue: "1" }, "ready"),
    salesSummary(store.id, month.from, month.to),
    salesSummary(store.id, week.from, week.to),
    supabase.rpc("search_orders", { p_store: store.id, p_query: "" })
      .select("id, order_no, ready_at, customers(name), order_items(quantity, books(title, book_code))")
      .eq("status", "ready").eq("is_overdue", true).order("ready_at").limit(LIMIT).then(unwrap),
    books().eq("is_low_stock", true).order("available_qty").order("book_code").limit(LIMIT),
    books().lt("negative_since", new Date(Date.now() - 7 * 86_400_000).toISOString()).order("negative_since").limit(LIMIT),
    role === "owner" ? pendingReturns(store.id) : null,
  ]);
  if (low.error || needsReceipt.error) throw new Error(`도서 조회 실패: ${(low.error ?? needsReceipt.error)?.message}`);

  const count = (n: number) => `${n.toLocaleString("ko-KR")}건`;
  const numbers = [
    { label: "오늘 주문", value: count(todayCount), href: `${base}/orders?from=${today}&to=${today}` },
    { label: "입고대기", value: count(byStatus[2]), href: `${base}/orders?status=awaiting_stock` },
    { label: "수령가능", value: count(byStatus[3]), href: `${base}/orders?status=ready` },
    { label: "보관 초과", value: count(overdueCount), href: `${base}/orders?status=ready&overdue=1`, alert: overdueCount > 0 },
    { label: "이번 달 순매출", value: formatWon(monthSales.net_amount), href: `${base}/sales?period=month`, sub: `이번 주 ${formatWon(weekSales.net_amount)}` },
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* async 서버 컴포넌트는 <X />가 아니라 await로 부른다. 자식으로 두면 나중에 도착하는 조각이 되어, 부하가 있을 때 하이드레이션 불일치가 났다. */}
      {await TransferBanner({ context })}
      <PageTitle>대시보드</PageTitle>
      {role === "owner" && (await SetupChecklist({ storeId: store.id, slug: store.slug }))}

      <ul aria-label="요약" className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {numbers.map((n) => (
          <li key={n.label}>
            <Link href={n.href} className={`flex h-full min-h-20 flex-col gap-1 card p-3 ${n.alert ? "border-danger-border" : ""}`}>
              <span className="text-sm text-muted-foreground">{n.label}</span>
              <strong className="text-2xl break-words">{n.value}</strong>
              {n.sub && <span className="text-xs text-muted-foreground">{n.sub}</span>}
            </Link>
          </li>
        ))}
      </ul>
      <p aria-label="상태별 주문" className="flex flex-wrap items-center gap-x-3 text-sm">
        <strong>상태별</strong>
        {statuses.map((s, i) => (
          <Link key={s} href={`${base}/orders?status=${s}`} className={linkClass}>{STATUS_LABELS[s]} {byStatus[i]}</Link>
        ))}
      </p>

      <div className="grid gap-3 lg:grid-cols-2">
        <ListCard title="보관 초과 주문" total={overdueCount} href={`${base}/orders?status=ready&overdue=1`} empty="보관 기간이 지난 주문이 없어요">
          {overdue.map((o) => (
            <Row key={o.id} href={`${base}/orders/${o.id}`} end={o.ready_at && <Chip className="bg-danger text-danger-foreground">{readyDayCount(o.ready_at, today)}일째</Chip>}>
              <span className="block font-mono">{o.order_no}</span>
              <span className="block truncate text-muted-foreground">{[o.customers?.name, orderBooks(o.order_items)].filter(Boolean).join(" · ")}</span>
            </Row>
          ))}
        </ListCard>
        <ListCard title="재고 부족 도서" total={low.count ?? 0} href={`${base}/books?filter=low`} empty="재고가 부족한 도서가 없어요">
          {low.data.map((b) => (
            <Row key={b.id} href={`${base}/books/${b.book_code}`} end={<StockBadge onHand={b.on_hand_qty} available={b.available_qty ?? 0} safetyStock={b.safety_stock} />}>
              <BookCode code={b.book_code} variantLabel={b.variant_label} /> {b.title}
            </Row>
          ))}
        </ListCard>
        <ListCard title="입고 등록 필요 (음수 7일 초과)" total={needsReceipt.count ?? 0} href={`${base}/books?filter=needs-receipt`} empty="입고 등록이 밀린 도서가 없어요">
          {needsReceipt.data.map((b) => (
            <Row key={b.id} href={`${base}/books/${b.book_code}`} end={`보유 ${b.on_hand_qty} · ${formatDay(b.negative_since!)}부터`}>
              <BookCode code={b.book_code} variantLabel={b.variant_label} /> {b.title}
            </Row>
          ))}
        </ListCard>
        {returns && (
          <ListCard title="반품 처리 대기" badge={<Chip className="bg-notice text-notice-foreground">대표 전용</Chip>} total={returns.length} href={`${base}/supplier-returns`} empty="반품 처리 대기 건이 없어요">
            {supplierGroups(returns).slice(0, LIMIT).map((g) => (
              <li key={g.supplierId} className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2">
                <span className="min-w-0">
                  <span className="block font-medium">{g.supplierName}</span>
                  <span className="block truncate text-muted-foreground">
                    {g.items.length > 1 ? `${g.items[0].title} 외 ${g.items.length - 1}건` : g.items[0].title} · 총 {g.qty.toLocaleString("ko-KR")}권
                  </span>
                </span>
                {context.writable && (
                  <Button asChild variant="outline" className="min-h-11">
                    <Link href={`${base}/supplier-returns/new?supplier=${g.supplierId}`}>반품 전표 만들기</Link>
                  </Button>
                )}
              </li>
            ))}
          </ListCard>
        )}
      </div>
    </div>
  );
}

type OrderBookRow = { quantity: number; books: { title: string; book_code: string } | null };

/** O-01과 같은 "첫 도서명 외 n권" (도서 코드 순) */
function orderBooks(items: OrderBookRow[]) {
  const sorted = [...items].sort((a, b) => (a.books?.book_code ?? "").localeCompare(b.books?.book_code ?? ""));
  return bookSummary(sorted.map((i) => i.books?.title ?? ""), sorted.reduce((sum, i) => sum + i.quantity, 0));
}

/** K-08 "반품 처리 대기"와 같은 매입처별 묶음 (먼저 조정된 매입처부터) */
function supplierGroups<T extends { supplierId: string; supplierName: string; qty: number; title: string }>(items: T[]) {
  const groups = new Map<string, { supplierId: string; supplierName: string; qty: number; items: T[] }>();
  for (const item of items) {
    const group = groups.get(item.supplierId) ?? { supplierId: item.supplierId, supplierName: item.supplierName, qty: 0, items: [] };
    group.qty += item.qty;
    group.items.push(item);
    groups.set(item.supplierId, group);
  }
  return [...groups.values()];
}

function ListCard({ title, badge, total, href, empty, children }: {
  title: string; badge?: React.ReactNode; total: number; href: string; empty: string; children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-1 card p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title} {total > 0 && <span className="text-muted-foreground">{total}</span>}</h2>
        <span className="flex shrink-0 items-center gap-2">
          {badge}
          <Link href={href} className={`${linkClass} text-sm`}>전체 보기</Link>
        </span>
      </div>
      {total === 0 ? <p className="py-2 text-sm text-muted-foreground">{empty}</p> : <ul className="divide-y text-sm">{children}</ul>}
    </section>
  );
}

function Row({ href, end, children }: { href: string; end: React.ReactNode; children: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 py-1">
        <span className="min-w-0 truncate">{children}</span>
        <span className="text-muted-foreground">{end}</span>
      </Link>
    </li>
  );
}
