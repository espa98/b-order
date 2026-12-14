// K-14 발주 목록
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { chipLinkClass, Field, linkClass, selectClass, Table } from "@/components/inventory/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon } from "@/lib/format";
import { PO_STATUS_LABELS, type PoStatus } from "@/lib/purchase/labels";
import { likeValue, listSuppliers, unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { memberNames } from "@/lib/store/member-names";
import { createClient } from "@/lib/supabase/server";

const PAGE_SIZE = 20;
const STATUSES = Object.keys(PO_STATUS_LABELS) as PoStatus[];
// 일부 입고·입고 완료는 입고 연결(2단계)부터 생긴다
const TABS: PoStatus[] = ["draft", "ordered", "canceled"];

type Search = { status?: string; supplier?: string; from?: string; to?: string; q?: string; page?: string };

const day = (value?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value ?? "") ? value! : "");

export default async function PurchaseOrdersPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Search>;
}) {
  const { store, writable } = await requireStoreContext((await params).slug);
  const search = await searchParams;
  const status = STATUSES.find((s) => s === search.status);
  const supplier = /^[0-9a-f-]{36}$/i.test(search.supplier ?? "") ? search.supplier! : "";
  const from = day(search.from);
  const to = day(search.to);
  const q = (search.q ?? "").trim().slice(0, 100);
  const page = Math.max(Math.trunc(Number(search.page)) || 1, 1);
  const base = `/s/${store.slug}/purchase-orders`;
  const supabase = await createClient();

  // 발주번호 또는 담긴 도서(제목·도서 코드·ISBN)로 찾는다
  let ids: string[] | null = null;
  if (q) {
    const value = likeValue(q);
    const [byNo, byBook] = await Promise.all([
      supabase.from("purchase_orders").select("id").eq("store_id", store.id).filter("po_no", "ilike", `%${q.replace(/[%_\\]/g, "\\$&")}%`).limit(200).then(unwrap),
      supabase.from("purchase_order_items").select("po_id, books!inner(id)").eq("store_id", store.id)
        .or(`title.ilike.${value},book_code.ilike.${value},isbn13.ilike.${value}`, { referencedTable: "books" }).limit(200).then(unwrap),
    ]);
    ids = [...new Set([...byNo.map((o) => o.id), ...byBook.map((i) => i.po_id)])];
  }

  let request = supabase.from("purchase_orders")
    .select("id, po_no, status, ordered_at, created_by, suppliers(name), purchase_order_items(qty, list_price)", { count: "exact" })
    .eq("store_id", store.id);
  if (status) request = request.eq("status", status);
  if (supplier) request = request.eq("supplier_id", supplier);
  // 작성일 기준(서울)
  if (from) request = request.gte("created_at", `${from}T00:00:00+09:00`);
  if (to) request = request.lte("created_at", `${to}T23:59:59.999+09:00`);
  if (ids) request = request.in("id", ids);
  const [{ data, count, error }, suppliers, names] = await Promise.all([
    request.order("created_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    listSuppliers(store.id, { activeOnly: false }),
    memberNames(store.id),
  ]);
  if (error) throw new Error(`발주 조회 실패: ${error.message}`);

  const href = (patch: Search) => {
    const next = Object.entries({ status: status ?? "", supplier, from, to, q, ...patch }).filter(([, v]) => v);
    return `${base}?${new URLSearchParams(next as [string, string][])}`;
  };
  const lastPage = Math.max(Math.ceil((count ?? 0) / PAGE_SIZE), 1);
  const newButton = writable && <Button asChild className="min-h-11"><Link href={`${base}/new`}>+ 발주서 작성</Link></Button>;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTitle>발주 목록</PageTitle>
        {newButton}
      </div>

      <nav aria-label="상태 탭" className="flex gap-2 overflow-x-auto pb-1">
        {[["", "전체"], ...TABS.map((s) => [s, PO_STATUS_LABELS[s]])].map(([value, label]) => (
          <Link key={label} href={href({ status: value, page: "" })} aria-current={(status ?? "") === value ? "page" : undefined} className={chipLinkClass((status ?? "") === value)}>
            {label}
          </Link>
        ))}
      </nav>

      <form action={base} role="search" className="grid items-end gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {status && <input type="hidden" name="status" value={status} />}
        <Field label="검색" htmlFor="po-q">
          <Input key={q} id="po-q" name="q" type="search" defaultValue={q} placeholder="발주번호·도서" />
        </Field>
        <Field label="매입처" htmlFor="po-filter-supplier">
          <select key={supplier} id="po-filter-supplier" name="supplier" defaultValue={supplier} className={selectClass}>
            <option value="">전체</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="작성 시작일" htmlFor="po-from"><Input id="po-from" name="from" type="date" defaultValue={from} /></Field>
        <Field label="작성 종료일" htmlFor="po-to"><Input id="po-to" name="to" type="date" defaultValue={to} /></Field>
        <Button type="submit" variant="outline" className="min-h-11">조회</Button>
      </form>

      {!data?.length ? (
        <EmptyState message={q || supplier || from || to || status ? "조건에 맞는 발주서가 없어요" : "아직 발주서가 없어요"} action={newButton} />
      ) : (
        <Table label="발주 목록" head={["발주번호", "발주일", "매입처", "품목", "수량", "정가 합계", "작성자", "상태"]}>
          {data.map((o) => (
            <tr key={o.id}>
              <td><Link href={`${base}/${o.id}`} className={`${linkClass} font-mono`}>{o.po_no}</Link></td>
              <td>{o.ordered_at ?? "-"}</td>
              <td>{o.suppliers?.name ?? "-"}</td>
              <td className="text-right">{o.purchase_order_items.length}종</td>
              <td className="text-right">{o.purchase_order_items.reduce((sum, i) => sum + i.qty, 0)}권</td>
              <td className="text-right">{formatWon(o.purchase_order_items.reduce((sum, i) => sum + i.qty * (i.list_price ?? 0), 0))}</td>
              <td>{names.get(o.created_by) ?? "-"}</td>
              <td>{PO_STATUS_LABELS[o.status]}</td>
            </tr>
          ))}
        </Table>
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
