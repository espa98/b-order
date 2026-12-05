// E-03 감사 이력 (대표, F-STORE-07)
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { Field, formatDateTime, linkClass, selectClass, Table } from "@/components/inventory/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AUDIT_KINDS, describeAudit, type AuditKind, type AuditNames } from "@/lib/audit/format";
import { E_PERM } from "@/lib/errors";
import { unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { memberNames } from "@/lib/store/member-names";
import { createClient } from "@/lib/supabase/server";

const PAGE_SIZE = 50;
type Search = { from?: string; to?: string; kind?: string; actor?: string; page?: string };
type Log = { action: string; target_id: string | null; detail: unknown };

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function AuditPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Search>;
}) {
  const { store, role } = await requireStoreContext((await params).slug);
  if (role !== "owner") return <p role="alert">{E_PERM}</p>;
  const search = await searchParams;
  const { from = "", to = "", actor = "" } = search;
  const kind = search.kind && search.kind in AUDIT_KINDS ? (search.kind as AuditKind) : "";
  const page = Math.max(Math.trunc(Number(search.page)) || 1, 1);
  const base = `/s/${store.slug}/settings/audit`;
  const supabase = await createClient();

  const actions: string[] = (kind ? [AUDIT_KINDS[kind]] : Object.values(AUDIT_KINDS)).flatMap((k) => [...k.actions]);
  let request = supabase.from("audit_logs")
    .select("id, created_at, actor_id, action, target_id, detail", { count: "exact" })
    .eq("store_id", store.id).in("action", actions);
  if (isDay(from)) request = request.gte("created_at", `${from}T00:00:00+09:00`);
  if (isDay(to)) request = request.lte("created_at", `${to}T23:59:59.999+09:00`);
  if (/^[0-9a-f-]{36}$/i.test(actor)) request = request.eq("actor_id", actor);
  const [{ data: logs, count, error }, users] = await Promise.all([
    request.order("id", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    memberNames(store.id),
  ]);
  if (error) throw new Error(`감사 이력 조회 실패: ${error.message}`);

  const names = await targetNames(store.id, logs, users);
  const href = (nextPage: number) =>
    `${base}?${new URLSearchParams(Object.entries({ from, to, kind, actor, page: String(nextPage) }).filter(([, v]) => v) as [string, string][])}`;
  const lastPage = Math.max(Math.ceil((count ?? 0) / PAGE_SIZE), 1);

  return (
    <div className="flex flex-col gap-3">
      <PageTitle>감사 이력</PageTitle>
      <form action={base} className="grid items-end gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="시작일" htmlFor="a-from"><Input key={from} id="a-from" name="from" type="date" defaultValue={from} /></Field>
        <Field label="종료일" htmlFor="a-to"><Input key={to} id="a-to" name="to" type="date" defaultValue={to} /></Field>
        <Field label="작업 종류" htmlFor="a-kind">
          <select key={kind} id="a-kind" name="kind" defaultValue={kind} className={selectClass}>
            <option value="">전체</option>
            {Object.entries(AUDIT_KINDS).map(([value, k]) => <option key={value} value={value}>{k.label}</option>)}
          </select>
        </Field>
        <Field label="처리자" htmlFor="a-actor">
          <select key={actor} id="a-actor" name="actor" defaultValue={actor} className={selectClass}>
            <option value="">전체</option>
            {[...users].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </Field>
        <Button type="submit" variant="outline" className="min-h-11">조회</Button>
      </form>

      {logs.length === 0 ? (
        <EmptyState message={from || to || kind || actor ? "조건에 맞는 이력이 없어요" : "아직 이력이 없어요"} />
      ) : (
        <Table label="감사 이력" head={["시각", "처리자", "작업", "대상", "변경 내용"]}>
          {logs.map((log) => {
            const row = describeAudit(log, names);
            return (
              <tr key={log.id} className="align-top">
                <td>{formatDateTime(log.created_at)}</td>
                <td>{users.get(log.actor_id ?? "") ?? "-"}</td>
                <td>{row.label}</td>
                <td className="max-w-56 truncate" title={row.target}>{row.target}</td>
                <td className="min-w-64 break-words whitespace-normal">{row.change}</td>
              </tr>
            );
          })}
        </Table>
      )}
      {lastPage > 1 && (
        <nav aria-label="페이지" className="flex items-center justify-center gap-4">
          {page > 1 && <Link href={href(page - 1)} className={linkClass}>이전</Link>}
          <span className="text-sm">{page} / {lastPage}</span>
          {page < lastPage && <Link href={href(page + 1)} className={linkClass}>다음</Link>}
        </nav>
      )}
    </div>
  );
}

/** 이 페이지에 나온 대상의 이름만 한 번에 읽는다 */
async function targetNames(storeId: string, logs: Log[], users: Map<string, string>): Promise<AuditNames> {
  const supabase = await createClient();
  const detail = (log: Log, key: string) => (log.detail as Record<string, unknown> | null)?.[key];
  const ids = (action: string, pick: (log: Log) => unknown = (log) => log.target_id) =>
    [...new Set(logs.filter((l) => l.action === action).map(pick).filter((v): v is string => typeof v === "string"))];

  const bookIds = ids("stock.adjust");
  const saleIds = ids("sale.return");
  const customerIds = [...ids("customer.merge"), ...ids("customer.merge", (l) => detail(l, "from"))];
  const supplierIds = ids("supplier_return.create", (l) => detail(l, "supplier_id"));
  const invitationIds = ids("invitation_accepted");

  const [books, sales, customers, suppliers, invitations] = await Promise.all([
    bookIds.length ? supabase.from("books").select("id, book_code, title").eq("store_id", storeId).in("id", bookIds).then(unwrap) : [],
    saleIds.length ? supabase.from("sales").select("id, orders(order_no)").eq("store_id", storeId).in("id", saleIds).then(unwrap) : [],
    customerIds.length ? supabase.from("customers").select("id, name").eq("store_id", storeId).in("id", customerIds).then(unwrap) : [],
    supplierIds.length ? supabase.from("suppliers").select("id, name").eq("store_id", storeId).in("id", supplierIds).then(unwrap) : [],
    invitationIds.length ? supabase.from("invitations").select("id, email").eq("store_id", storeId).in("id", invitationIds).then(unwrap) : [],
  ]);

  return {
    users,
    books: new Map(books.map((b) => [b.id, `${b.book_code} ${b.title}`])),
    sales: new Map(sales.map((s) => [s.id, s.orders?.order_no ?? "-"])),
    customers: new Map(customers.map((c) => [c.id, c.name])),
    suppliers: new Map(suppliers.map((s) => [s.id, s.name])),
    invitations: new Map(invitations.map((i) => [i.id, String(i.email)])),
  };
}
