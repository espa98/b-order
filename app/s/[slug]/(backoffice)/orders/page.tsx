// O-01 주문 목록
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { chipLinkClass, Field, formatDay, linkClass, selectClass, Table } from "@/components/inventory/ui";
import { OrderStatus } from "@/components/order-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon, maskPhone } from "@/lib/format";
import { CHANNEL_LABELS, STATUS_LABELS, type OrderChannel, type OrderStatusValue } from "@/lib/orders/labels";
import { bookSummary } from "@/lib/orders/message";
import { currentUserId, listMembers } from "@/lib/orders/queries";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

const PAGE_SIZE = 20;
const STATUSES = Object.keys(STATUS_LABELS) as OrderStatusValue[];
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

type Search = {
  status?: string; q?: string; from?: string; to?: string; channel?: string; assignee?: string; overdue?: string; page?: string;
};

export default async function OrdersPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Search>;
}) {
  const { store, writable } = await requireStoreContext((await params).slug);
  const search = await searchParams;
  const { from = "", to = "", channel = "", assignee = "", overdue = "" } = search;
  const q = (search.q ?? "").trim().slice(0, 100);
  const status = STATUSES.find((s) => s === search.status);
  const page = Math.max(Math.trunc(Number(search.page)) || 1, 1);
  const base = `/s/${store.slug}`;
  const members = await listMembers(store.id);
  const myId = await currentUserId();
  const supabase = await createClient();

  // 탭 건수와 목록이 같은 조건을 쓴다
  function filtered<T extends boolean>(head: T) {
    let request = supabase
      .rpc("search_orders", { p_store: store.id, p_query: q }, { count: "exact", head })
      .select(
        "id, order_no, created_at, ready_at, status, channel, total_amount, assignee_id, is_overdue, customers(name, phone), order_items(quantity, books(title, book_code))",
      );
    if (isDay(from)) request = request.gte("created_at", `${from}T00:00:00+09:00`);
    if (isDay(to)) request = request.lte("created_at", `${to}T23:59:59.999+09:00`);
    if (channel in CHANNEL_LABELS) request = request.eq("channel", channel as OrderChannel);
    if (assignee === "me") request = request.eq("assignee_id", myId);
    else if (members.some((m) => m.id === assignee)) request = request.eq("assignee_id", assignee);
    if (overdue === "1") request = request.eq("is_overdue", true);
    return request;
  }

  const counts = await Promise.all(
    [undefined, ...STATUSES].map(async (s) => {
      const request = filtered(true);
      const { count, error } = await (s ? request.eq("status", s) : request);
      if (error) throw new Error(`주문 건수 조회 실패: ${error.message}`);
      return count ?? 0;
    }),
  );

  let list = filtered(false);
  if (status) list = list.eq("status", status);
  // 수령가능 탭은 보관 기간이 오래된 순
  list = status === "ready" ? list.order("ready_at") : list.order("created_at", { ascending: false });
  const { data: orders, error } = await list.order("order_no", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error(`주문 조회 실패: ${error.message}`);

  const href = (patch: Search) => {
    const next = Object.entries({ status: status ?? "", q, from, to, channel, assignee, overdue, ...patch }).filter(([, v]) => v);
    return `${base}/orders?${new URLSearchParams(next as [string, string][])}`;
  };
  const total = counts[status ? STATUSES.indexOf(status) + 1 : 0];
  const lastPage = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  const tabs = [["", "전체"], ...STATUSES.map((s) => [s, STATUS_LABELS[s]])];
  const newButton = writable && <Button asChild className="min-h-11"><Link href={`${base}/orders/new`}>+ 주문 등록</Link></Button>;

  const rows = (orders ?? []).map((o) => {
    const items = [...o.order_items].sort((a, b) => (a.books?.book_code ?? "").localeCompare(b.books?.book_code ?? ""));
    return {
      id: o.id,
      orderNo: o.order_no,
      createdAt: formatDay(o.created_at),
      customer: o.customers?.name ?? "-",
      phone: o.customers?.phone ? maskPhone(o.customers.phone) : "",
      books: bookSummary(items.map((i) => i.books?.title ?? ""), items.reduce((sum, i) => sum + i.quantity, 0)),
      amount: formatWon(o.total_amount),
      channel: CHANNEL_LABELS[o.channel],
      assignee: members.find((m) => m.id === o.assignee_id)?.name ?? "-",
      status: o.status,
      overdue: !!o.is_overdue,
    };
  });
  const overdueChip = <Chip className="bg-red-100 text-red-800">보관 초과</Chip>;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTitle>주문 목록</PageTitle>
        {newButton}
      </div>

      <nav aria-label="상태 탭" className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map(([value, label], index) => (
          <Link
            key={label}
            href={href({ status: value, page: "" })}
            aria-current={(status ?? "") === value ? "page" : undefined}
            className={chipLinkClass((status ?? "") === value)}
          >
            {label} {counts[index]}
          </Link>
        ))}
      </nav>

      <form action={`${base}/orders`} role="search" className="grid items-end gap-2 sm:grid-cols-2 lg:grid-cols-6">
        {status && <input type="hidden" name="status" value={status} />}
        <Field label="검색" htmlFor="o-q" className="sm:col-span-2">
          <Input key={q} id="o-q" name="q" type="search" defaultValue={q} placeholder="주문번호·고객·뒤 4자리·도서" />
        </Field>
        <Field label="시작일" htmlFor="o-from"><Input id="o-from" name="from" type="date" defaultValue={from} /></Field>
        <Field label="종료일" htmlFor="o-to"><Input id="o-to" name="to" type="date" defaultValue={to} /></Field>
        <Field label="경로" htmlFor="o-channel">
          <select key={channel} id="o-channel" name="channel" defaultValue={channel} className={selectClass}>
            <option value="">전체</option>
            {Object.entries(CHANNEL_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label="담당자" htmlFor="o-assignee">
          <select key={assignee} id="o-assignee" name="assignee" defaultValue={assignee} className={selectClass}>
            <option value="">전체</option>
            <option value="me">나</option>
            {members.filter((m) => m.id !== myId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input key={overdue} type="checkbox" name="overdue" value="1" defaultChecked={overdue === "1"} className="size-5" />
          보관 초과만
        </label>
        <Button type="submit" variant="outline" className="min-h-11">조회</Button>
      </form>

      {rows.length === 0 ? (
        <EmptyState
          message={q || from || to || channel || assignee || overdue ? "조건에 맞는 주문이 없어요" : status ? `${STATUS_LABELS[status]} 주문이 없어요` : "아직 주문이 없어요"}
          action={newButton}
        />
      ) : (
        <>
          {/* 휴대폰: 카드 */}
          <ul aria-label="주문 카드" className="flex flex-col gap-2 md:hidden">
            {rows.map((o) => (
              <li key={o.id}>
                <Link href={`${base}/orders/${o.id}`} className="flex flex-col gap-1 rounded-lg border p-3 text-sm">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono">{o.orderNo}</span>
                    <span className="flex gap-1">{o.overdue && overdueChip}<OrderStatus status={o.status} /></span>
                  </span>
                  <span>{o.customer} · {o.books}</span>
                  <span className="font-semibold">{o.amount}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
            <Table label="주문 목록" head={["주문번호", "등록일", "고객", "도서", "금액", "경로", "담당자", "상태"]}>
              {rows.map((o) => (
                <tr key={o.id}>
                  <td><Link href={`${base}/orders/${o.id}`} className={`${linkClass} font-mono`}>{o.orderNo}</Link></td>
                  <td>{o.createdAt}</td>
                  <td>{o.customer} <span className="text-muted-foreground">{o.phone}</span></td>
                  <td className="max-w-56 truncate">{o.books}</td>
                  <td className="text-right">{o.amount}</td>
                  <td>{o.channel}</td>
                  <td>{o.assignee}</td>
                  <td><span className="inline-flex gap-1"><OrderStatus status={o.status} />{o.overdue && overdueChip}</span></td>
                </tr>
              ))}
            </Table>
          </div>
        </>
      )}

      {lastPage > 1 && (
        <nav aria-label="페이지" className="flex items-center justify-center gap-4">
          {page > 1 && <Link href={href({ page: String(page - 1) })} className={linkClass}>이전</Link>}
          <span className="text-sm">{page} / {lastPage}</span>
          {page < lastPage && <Link href={href({ page: String(page + 1) })} className={linkClass}>다음</Link>}
        </nav>
      )}
    </div>
  );
}
