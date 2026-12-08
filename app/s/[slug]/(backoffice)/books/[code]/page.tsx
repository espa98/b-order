// K-03 도서 상세 (탭 4개)
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookCode } from "@/components/book-code";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { ActiveToggle } from "@/components/inventory/active-toggle";
import { AdjustButton } from "@/components/inventory/adjust-dialog";
import { chipLinkClass, formatDateTime, linkClass, Table } from "@/components/inventory/ui";
import { AddCustomerWatch, NotifiedButton } from "@/components/orders/watches";
import { StockBadge } from "@/components/stock-badge";
import { Button } from "@/components/ui/button";
import { formatWon, maskPhone } from "@/lib/format";
import { ADJUST_REASONS, MOVEMENT_LABELS } from "@/lib/stock/messages";
import { formatRate } from "@/lib/stock/lots";
import { listSuppliers, lotsByBook, unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { memberNames } from "@/lib/store/member-names";
import { createClient } from "@/lib/supabase/server";

const TABS = [["movements", "재고 이력"], ["suppliers", "매입처별 입고"], ["orders", "기다리는 주문"], ["watches", "입고 안내 대상"]] as const;
const PAGE = 50;

type Client = Awaited<ReturnType<typeof createClient>>;
type TabProps = { supabase: Client; storeId: string; bookId: string; base: string };

export default async function BookDetailPage({ params, searchParams }: {
  params: Promise<{ slug: string; code: string }>;
  searchParams: Promise<{ tab?: string; limit?: string }>;
}) {
  const { slug, code } = await params;
  const { store, role, writable } = await requireStoreContext(slug);
  const { tab: rawTab, limit: rawLimit } = await searchParams;
  const tab = TABS.find(([value]) => value === rawTab)?.[0] ?? "movements";
  const limit = Math.min(Math.max(Math.trunc(Number(rawLimit)) || PAGE, PAGE), 1000);
  const base = `/s/${store.slug}`;
  const supabase = await createClient();

  const { data: book, error } = await supabase.from("books").select("*").eq("store_id", store.id).eq("book_code", code).maybeSingle();
  if (error) throw new Error(`도서 조회 실패: ${error.message}`);
  if (!book) notFound();

  const siblings = book.isbn13
    ? unwrap(await supabase.from("books").select("book_code, variant_label").eq("store_id", store.id).eq("isbn13", book.isbn13).neq("id", book.id).order("book_code"))
    : [];
  const openOrders = unwrap(
    await supabase.from("order_items").select("order_id, orders!inner(status)").eq("store_id", store.id).eq("book_id", book.id)
      .in("orders.status", ["received", "confirmed", "awaiting_stock", "ready"]),
  );
  const openCount = new Set(openOrders.map((o) => o.order_id)).size;
  const lots = (await lotsByBook(store.id, [book.id])).get(book.id) ?? [];
  const shownLots = lots.filter((l) => l.qty !== 0);
  const available = book.available_qty ?? 0;
  const owner = role === "owner";
  const tabProps = { supabase, storeId: store.id, bookId: book.id, base };

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        <BookCode code={book.book_code} variantLabel={book.variant_label} />
        <h1 className="text-xl font-bold break-keep">{book.title}</h1>
        <p className="text-sm text-muted-foreground">
          {[book.author, book.publisher, book.isbn13 && `ISBN ${book.isbn13}`].filter(Boolean).join(" · ")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{formatWon(book.price)}</span>
          {book.list_price !== null && <span className="text-sm text-muted-foreground">정가 {formatWon(book.list_price)}</span>}
          <StockBadge onHand={book.on_hand_qty} available={available} safetyStock={book.safety_stock} />
          {!book.is_active && <Chip className="border">비활성</Chip>}
        </div>
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {[["보유", book.on_hand_qty], ["예약", book.reserved_qty], ["가용", available], ["안전 재고", book.safety_stock]].map(([label, value]) => (
            <div key={label} className="flex gap-1"><dt className="text-muted-foreground">{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        {shownLots.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="text-muted-foreground">매입율별 재고</span>
            <ul aria-label="매입율별 재고" className="flex flex-wrap gap-x-4 gap-y-1">
              {shownLots.map((l) => (
                <li key={l.id} className={l.qty < 0 ? "text-destructive" : undefined}>{formatRate(l.rate)} {l.qty}권</li>
              ))}
            </ul>
          </div>
        )}
        {book.tags.length > 0 && <p className="flex flex-wrap gap-1">{book.tags.map((t) => <Chip key={t} className="bg-muted">#{t}</Chip>)}</p>}
        {book.memo && <p className="text-sm whitespace-pre-wrap"><span className="text-muted-foreground">내부 메모 </span>{book.memo}</p>}
        {siblings.length > 0 && (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            같은 ISBN:
            {siblings.map((s) => (
              <Link key={s.book_code} href={`${base}/books/${s.book_code}`} className={linkClass}>
                <BookCode code={s.book_code} variantLabel={s.variant_label} />
              </Link>
            ))}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {writable && book.is_active && (
            <Button asChild className="min-h-11"><Link href={`${base}/receipts/new?book=${book.book_code}`}>입고</Link></Button>
          )}
          {writable && owner && (
            <AdjustButton
              slug={store.slug}
              book={{ id: book.id, label: `${book.book_code} ${book.title}`, onHand: book.on_hand_qty, defaultSupplierId: book.default_supplier_id }}
              suppliers={await listSuppliers(store.id)}
              lots={lots}
            />
          )}
          {writable && book.is_active && (
            <Button asChild variant="outline" className="min-h-11"><Link href={`${base}/orders/new?book=${book.book_code}`}>주문 등록</Link></Button>
          )}
          {writable && (
            <Button asChild variant="outline" className="min-h-11"><Link href={`${base}/contents/new?book=${book.book_code}`}>콘텐츠 작성</Link></Button>
          )}
          {writable && (
            <>
              <Button asChild variant="outline" className="min-h-11"><Link href={`${base}/books/${book.book_code}/edit`}>수정</Link></Button>
              <ActiveToggle
                slug={store.slug}
                kind="book"
                id={book.id}
                name={book.book_code}
                active={book.is_active}
                warning={openCount ? `진행 중인 주문이 ${openCount}건 있어요. ` : ""}
              />
            </>
          )}
        </div>
      </header>

      <nav aria-label="도서 상세 탭" className="flex flex-wrap gap-2">
        {TABS.map(([value, label]) => (
          <Link key={value} href={`${base}/books/${book.book_code}?tab=${value}`} scroll={false} aria-current={tab === value ? "page" : undefined} className={chipLinkClass(tab === value)}>
            {label}
          </Link>
        ))}
      </nav>

      {tab === "movements" && <Movements {...tabProps} limit={limit} code={book.book_code} />}
      {tab === "suppliers" && <SupplierHistory {...tabProps} avgCost={book.avg_cost} />}
      {tab === "orders" && <WaitingOrders {...tabProps} />}
      {tab === "watches" && <Watches {...tabProps} slug={store.slug} writable={writable} />}
    </div>
  );
}

async function Movements({ supabase, storeId, bookId, base, limit, code }: TabProps & { limit: number; code: string }) {
  const rows = unwrap(
    await supabase.from("stock_movements")
      .select("id, type, affects, qty_delta, on_hand_after, adjust_reason, memo, created_at, actor_id, orders(id, order_no), receipts(invoice_no, received_at), stock_lots(purchase_rate)")
      .eq("store_id", storeId).eq("book_id", bookId)
      .order("created_at", { ascending: false }).order("id").limit(limit + 1),
  );
  if (rows.length === 0) return <EmptyState message="아직 재고 이력이 없어요" />;
  const names = await memberNames(storeId);

  return (
    <div className="flex flex-col gap-2">
      <Table label="재고 이력" head={["일시", "종류", "수량", "결과 보유", "처리자", "연결", "메모"]}>
        {rows.slice(0, limit).map((m) => (
          <tr key={m.id}>
            <td>{formatDateTime(m.created_at)}</td>
            <td>
              {MOVEMENT_LABELS[m.type]}
              {m.adjust_reason && ` (${ADJUST_REASONS[m.adjust_reason]})`}
              {m.stock_lots && <span className="text-muted-foreground"> · {formatRate(m.stock_lots.purchase_rate)}</span>}
            </td>
            <td className="text-right">{m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta}</td>
            <td className={m.on_hand_after < 0 ? "text-right text-destructive" : "text-right"}>{m.on_hand_after}</td>
            <td>{names.get(m.actor_id) ?? "-"}</td>
            <td>
              {m.orders ? <Link href={`${base}/orders/${m.orders.id}`} className="underline">{m.orders.order_no}</Link>
                : m.receipts ? `입고 ${m.receipts.received_at}${m.receipts.invoice_no ? ` · ${m.receipts.invoice_no}` : ""}` : "-"}
            </td>
            <td className="max-w-48 truncate">{m.memo ?? ""}</td>
          </tr>
        ))}
      </Table>
      {rows.length > limit && (
        <Link href={`${base}/books/${code}?tab=movements&limit=${limit + PAGE}`} scroll={false} className={linkClass}>더 보기</Link>
      )}
    </div>
  );
}

async function SupplierHistory({ supabase, storeId, bookId, avgCost }: TabProps & { avgCost: number | null }) {
  const rows = unwrap(
    await supabase.from("receipt_items")
      .select("id, qty, unit_cost, list_price, purchase_rate, receipts!inner(received_at, created_at, suppliers(name))")
      .eq("store_id", storeId).eq("book_id", bookId).is("receipts.canceled_at", null).limit(500),
  );
  const order = (r: (typeof rows)[number]) => `${r.receipts.received_at} ${r.receipts.created_at}`;
  const sorted = [...rows].sort((a, b) => order(b).localeCompare(order(a)));
  const latest = new Map<string, number>();
  for (const r of sorted) {
    const name = r.receipts.suppliers?.name ?? "-";
    if (r.unit_cost !== null && !latest.has(name)) latest.set(name, r.unit_cost);
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">이동평균 매입가 <strong>{avgCost === null ? "-" : formatWon(avgCost)}</strong></p>
      {latest.size > 0 && (
        <ul aria-label="매입처별 최근 매입가" className="flex flex-wrap gap-x-4 text-sm">
          {[...latest].map(([name, cost]) => <li key={name}>{name} 최근 {formatWon(cost)}</li>)}
        </ul>
      )}
      {sorted.length === 0 ? (
        <EmptyState message="아직 입고한 적이 없어요" />
      ) : (
        <Table label="매입처별 입고" head={["매입처", "입고일", "정가", "매입율", "단가", "수량", "매입금액"]}>
          {sorted.map((r) => (
            <tr key={r.id}>
              <td>{r.receipts.suppliers?.name ?? "-"}</td>
              <td>{r.receipts.received_at}</td>
              <td className="text-right">{r.list_price === null ? "-" : formatWon(r.list_price)}</td>
              <td className="text-right">{r.purchase_rate === null ? "-" : `${r.purchase_rate}%`}</td>
              <td className="text-right">{r.unit_cost === null ? "-" : formatWon(r.unit_cost)}</td>
              <td className="text-right">{r.qty}</td>
              <td className="text-right">{r.unit_cost === null ? "-" : formatWon(r.unit_cost * r.qty)}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

async function WaitingOrders({ supabase, storeId, bookId, base }: TabProps) {
  const rows = unwrap(
    await supabase.from("order_items")
      .select("id, quantity, reserved_qty, orders!inner(id, order_no, status, created_at, customers(name))")
      .eq("store_id", storeId).eq("book_id", bookId).eq("orders.status", "awaiting_stock"),
  ).filter((r) => r.reserved_qty < r.quantity)
    .sort((a, b) => a.orders.created_at.localeCompare(b.orders.created_at));
  if (rows.length === 0) return <EmptyState message="이 책을 기다리는 주문이 없어요" />;

  return (
    <Table label="기다리는 주문" head={["접수", "주문번호", "고객", "필요 수량"]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td>{formatDateTime(r.orders.created_at)}</td>
          <td><Link href={`${base}/orders/${r.orders.id}`} className="underline">{r.orders.order_no}</Link></td>
          <td>{r.orders.customers?.name ?? "-"}</td>
          <td className="text-right">{r.quantity - r.reserved_qty}</td>
        </tr>
      ))}
    </Table>
  );
}

async function Watches({ supabase, storeId, bookId, slug, writable }: TabProps & { slug: string; writable: boolean }) {
  const rows = unwrap(
    await supabase.from("restock_watches").select("id, created_at, customers(name, phone)")
      .eq("store_id", storeId).eq("book_id", bookId).is("notified_at", null).order("created_at"),
  );
  const add = writable && <AddCustomerWatch slug={slug} bookId={bookId} />;
  if (rows.length === 0) return <div className="flex flex-col gap-3">{add}<EmptyState message="입고 안내 대상이 없어요" /></div>;

  return (
    <div className="flex flex-col gap-3">
    {add}
    <Table label="입고 안내 대상" head={["등록", "고객", "연락처", "처리"]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td>{formatDateTime(r.created_at)}</td>
          <td>{r.customers?.name ?? "-"}</td>
          <td>{r.customers?.phone ? maskPhone(r.customers.phone) : "-"}</td>
          <td>{writable && <NotifiedButton slug={slug} watchId={r.id} />}</td>
        </tr>
      ))}
    </Table>
    </div>
  );
}
