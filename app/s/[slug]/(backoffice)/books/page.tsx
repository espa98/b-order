// K-01 도서 목록
import Link from "next/link";
import { BookCode } from "@/components/book-code";
import { PageTitle } from "@/components/backoffice/pages";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { chipLinkClass, linkClass, Table } from "@/components/inventory/ui";
import { StockBadge } from "@/components/stock-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pendingImportBooks } from "@/lib/books/import-queries";
import { formatWon } from "@/lib/format";
import { likeValue, unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

const PAGE_SIZE = 50;
const FILTERS = [["low", "재고 부족"], ["negative", "미입고 판매"], ["needs-receipt", "입고 등록 필요"], ["inactive", "비활성 포함"]] as const;

type Search = { q?: string; filter?: string; tag?: string; page?: string };

export default async function BooksPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Search>;
}) {
  const { store, writable } = await requireStoreContext((await params).slug);
  const { q = "", filter = "", tag = "", page: rawPage } = await searchParams;
  const page = Math.max(Math.trunc(Number(rawPage)) || 1, 1);
  const base = `/s/${store.slug}`;
  const supabase = await createClient();

  let request = supabase
    .from("books")
    .select("id, book_code, title, variant_label, price, on_hand_qty, reserved_qty, available_qty, safety_stock, is_active", { count: "exact" })
    .eq("store_id", store.id);
  if (filter !== "inactive") request = request.eq("is_active", true);
  if (filter === "low") request = request.eq("is_low_stock", true);
  if (filter === "negative") request = request.lt("on_hand_qty", 0);
  // 보유가 음수가 된 지 7일 지남
  if (filter === "needs-receipt") request = request.lt("negative_since", new Date(Date.now() - 7 * 86_400_000).toISOString());
  if (tag) request = request.contains("tags", [tag]);
  const text = q.trim().slice(0, 100);
  if (text) {
    const value = likeValue(text);
    request = request.or(`book_code.ilike.${value},isbn13.ilike.${value},title.ilike.${value},author.ilike.${value}`);
  }
  const { data: books, count, error } = await request.order("book_code").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error(`도서 조회 실패: ${error.message}`);

  const tagRows = unwrap(await supabase.from("books").select("tags").eq("store_id", store.id).not("tags", "eq", "{}").limit(1000));
  const tags = [...new Set(tagRows.flatMap((r) => r.tags))].sort();

  const href = (patch: Search) => {
    const next = Object.entries({ q: text, filter, tag, ...patch }).filter(([, v]) => v) as [string, string][];
    return `${base}/books?${new URLSearchParams(next)}`;
  };
  const lastPage = Math.max(Math.ceil((count ?? 0) / PAGE_SIZE), 1);
  // CSV로 등록했지만 아직 입고하지 않은 도서
  const pendingImport = writable ? (await pendingImportBooks(store.id)).length : 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTitle>도서 목록</PageTitle>
        {writable && (
          <div className="flex gap-2">
            <Button asChild className="min-h-11"><Link href={`${base}/books/new`}>+ 도서 등록</Link></Button>
            <Button asChild variant="outline" className="min-h-11"><Link href={`${base}/books/import`}>CSV로 등록</Link></Button>
            <Button asChild variant="outline" className="min-h-11"><Link href={`${base}/receipts/new`}>입고 등록</Link></Button>
          </div>
        )}
      </div>

      {pendingImport > 0 && (
        <p role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-warn-border bg-warn/50 p-3 text-sm text-warn-foreground">
          CSV로 등록한 도서 {pendingImport}권이 입고 정리를 기다려요.
          <Link href={`${base}/books/import/settle`} className={linkClass}>입고 정리하기</Link>
        </p>
      )}

      <form action={`${base}/books`} role="search" className="flex gap-2">
        {filter && <input type="hidden" name="filter" value={filter} />}
        {tag && <input type="hidden" name="tag" value={tag} />}
        <label htmlFor="books-q" className="sr-only">도서 코드·ISBN·제목·저자 검색</label>
        <Input key={text} id="books-q" name="q" type="search" defaultValue={text} placeholder="도서 코드·ISBN·제목·저자" />
        <Button type="submit" className="min-h-11">검색</Button>
      </form>

      <nav aria-label="필터" className="flex flex-wrap gap-2">
        {FILTERS.map(([value, label]) => (
          <Link key={value} href={href({ filter: filter === value ? "" : value, page: "" })} aria-current={filter === value ? "true" : undefined} className={chipLinkClass(filter === value)}>
            {label}
          </Link>
        ))}
        {tags.map((t) => (
          <Link key={`tag-${t}`} href={href({ tag: tag === t ? "" : t, page: "" })} aria-current={tag === t ? "true" : undefined} className={chipLinkClass(tag === t)}>
            #{t}
          </Link>
        ))}
      </nav>

      <p className="text-sm text-muted-foreground">{(count ?? 0).toLocaleString("ko-KR")}건</p>
      {books.length === 0 ? (
        <EmptyState
          message={text || filter || tag ? "조건에 맞는 도서가 없어요" : "아직 도서가 없어요"}
          action={writable && <Button asChild className="min-h-11"><Link href={`${base}/books/new`}>+ 도서 등록</Link></Button>}
        />
      ) : (
        <Table label="도서 목록" head={["도서 코드", "제목", "구분명", "판매가", "보유", "예약", "가용", "상태"]}>
          {books.map((b) => (
            <tr key={b.id}>
              <td><Link href={`${base}/books/${b.book_code}`} className={linkClass}><BookCode code={b.book_code} /></Link></td>
              <td className="max-w-64 truncate">{b.title}</td>
              <td>{b.variant_label ?? "-"}</td>
              <td className="text-right">{formatWon(b.price)}</td>
              <td className={b.on_hand_qty < 0 ? "text-right text-destructive" : "text-right"}>{b.on_hand_qty}</td>
              <td className="text-right">{b.reserved_qty}</td>
              <td className="text-right">{b.available_qty}</td>
              <td>
                <span className="inline-flex items-center gap-1">
                  <StockBadge onHand={b.on_hand_qty} available={b.available_qty ?? 0} safetyStock={b.safety_stock} />
                  {!b.is_active && <Chip className="border">비활성</Chip>}
                </span>
              </td>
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
