import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { ExternalErrorBanner } from "@/components/external-error-banner";
import { BookList, BookRow, Yes24Source } from "@/components/storefront/book";
import { ClosedStore } from "@/components/storefront/closed-store";
import { StoreHeader } from "@/components/storefront/header";
import { SearchForm } from "@/components/storefront/search-form";
import { SortSelect } from "@/components/storefront/sort-select";
import { parseView, type View } from "@/components/storefront/view-mode";
import { currentView } from "@/components/storefront/view-mode-server";
import { ViewToggle } from "@/components/storefront/view-toggle";
import { Button } from "@/components/ui/button";
import { classifyQuery, MAX_QUERY_LENGTH, type SearchQuery } from "@/lib/books/query";
import { searchForMember, searchForVisitor, type Yes24Source as Source } from "@/lib/books/search";
import { storeBookRepo } from "@/lib/books/store-repo";
import { eRate } from "@/lib/messages";
import { loadStorefront, type Storefront } from "@/lib/store/storefront";
import { cn } from "@/lib/utils";
import { createRateLimiter } from "@/lib/yes24/rate-limit";
import { yes24Detail, yes24Search } from "@/lib/yes24/server";
import { PAGE_SIZE, parseSort, SEARCH_SORTS, type SearchSort } from "@/lib/yes24/types";

export const metadata = { robots: { index: false } };

// 방문자 검색은 IP당 분당 20회 (F-LAND-02)
const visitorLimit = createRateLimiter(20);
const MAX_PAGE = 50;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

async function search({ slug, base, member }: Storefront, query: SearchQuery, q: string, page: number, storeOnly: boolean, sort: SearchSort, view: View) {
  const source: Source = {
    search: (text, p, s) => yes24Search(slug, text, p, s),
    detail: (isbn13) => yes24Detail(slug, isbn13),
  };
  const href = (isbn13: string | null) => (isbn13 ? `${base}/book/${isbn13}?q=${encodeURIComponent(q)}` : null);

  if (member) {
    const result = await searchForMember(source, await storeBookRepo(member.store.id), query, page, storeOnly, sort);
    const rows = result.books.map((book) => <BookRow key={book.key} view={view} viewer="member" book={book} href={href(book.isbn13)} target={{ slug, writable: member.writable }} />);
    return { ...result, rows };
  }
  const result = await searchForVisitor(source, query, page, sort);
  const rows = result.books.map((book) => <BookRow key={book.key} view={view} viewer="visitor" book={book} href={href(book.isbn13)} />);
  return { ...result, rows };
}

// L-02 검색 결과
export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string | string[]; page?: string; store?: string; sort?: string; view?: string }>;
}) {
  const front = await loadStorefront((await params).slug);
  if (!front.store.is_open) return <ClosedStore {...front} />;
  const { base, member } = front;

  const raw = await searchParams;
  const q = first(raw.q).trim().slice(0, MAX_QUERY_LENGTH);
  if (!q) redirect(base);
  const page = Math.min(Math.max(Math.trunc(Number(raw.page)) || 1, 1), MAX_PAGE);
  const storeOnly = !!member && raw.store === "1";
  const sort = parseSort(first(raw.sort));
  const view = await currentView(raw.view);
  // 주소에 view가 있으면 쪽·정렬 링크에도 이어 붙인다(공유한 링크가 같은 보기로 열리게)
  const viewParam = parseView(raw.view);
  const query = classifyQuery(q, member ? "member" : "visitor");
  // 정렬은 예스24 키워드 검색에만 있다 (ISBN·도서 코드·매장 도서만 보기는 정렬할 결과가 아니다)
  const sortable = query.kind === "keyword" && !storeOnly;

  let retryAfter = 0;
  if (!member) {
    const h = await headers();
    retryAfter = visitorLimit(h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown");
  }
  const result = retryAfter
    ? null
    : await search(front, query, q, page, storeOnly, sort, view);

  const hrefFor = (p: number, s: SearchSort) =>
    `${base}/search?${new URLSearchParams({
      q,
      page: String(p),
      ...(storeOnly ? { store: "1" } : {}),
      ...(s !== "default" ? { sort: s } : {}),
      ...(viewParam ? { view: viewParam } : {}),
    })}`;
  const viewHref = (v: View) =>
    `${base}/search?${new URLSearchParams({ q, ...(storeOnly ? { store: "1" } : {}), ...(sort !== "default" ? { sort } : {}), view: v })}`;
  const pageHref = (p: number) => hrefFor(p, sort);
  const lastPage = result ? Math.min(Math.ceil(result.total / PAGE_SIZE), MAX_PAGE) : 0;
  const pageLink = "inline-flex min-h-11 items-center px-2 text-sm";
  const pageNumber = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-2 text-sm";
  /** 현재 쪽 앞뒤로 최대 5개 번호 */
  const pageWindow = (current: number, last: number) => {
    const start = Math.max(1, Math.min(current - 2, last - 4));
    return Array.from({ length: Math.min(5, last) }, (_, i) => start + i);
  };

  return (
    <>
      <StoreHeader {...front} />
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-3 p-4">
        <SearchForm base={base} member={!!member} query={q} storeOnly={storeOnly} />
        {!result ? (
          <p role="alert">{eRate(retryAfter)}</p>
        ) : (
          <>
            {result.externalError && (
              <ExternalErrorBanner
                actions={
                  <Button asChild variant="outline" className="min-h-11">
                    <Link href={pageHref(page)} prefetch={false}>다시 시도</Link>
                  </Button>
                }
              />
            )}
            {(!result.externalError || result.rows.length > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-x-4">
                <p className="text-sm text-muted-foreground">‘{q}’ 검색 결과 {result.total.toLocaleString("ko-KR")}권</p>
                {sortable && (
                  <>
                    <div className="sm:hidden">
                      <SortSelect action={`${base}/search`} q={q} storeOnly={storeOnly} sort={sort} />
                    </div>
                    <nav aria-label="정렬" className="hidden items-center gap-2 sm:flex">
                      {SEARCH_SORTS.map((s) => (
                        <Link
                          key={s.value}
                          href={hrefFor(1, s.value)}
                          prefetch={false}
                          aria-current={s.value === sort ? "true" : undefined}
                          className={cn(
                            "inline-flex min-h-11 items-center rounded-full border px-4 text-sm whitespace-nowrap",
                            s.value === sort && "bg-primary text-primary-foreground",
                          )}
                        >
                          {s.label}
                        </Link>
                      ))}
                    </nav>
                  </>
                )}
                <ViewToggle view={view} hrefs={{ list: viewHref("list"), card: viewHref("card") }} />
              </div>
            )}
            {result.rows.length > 0 ? (
              <>
                <BookList view={view}>{result.rows}</BookList>
                <Yes24Source />
              </>
            ) : (
              !result.externalError && (
                <EmptyState
                  message="검색 결과가 없어요"
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button asChild variant="outline" className="min-h-11"><Link href={`${base}/ai-search?q=${encodeURIComponent(q)}`} prefetch={false}>AI로 찾기</Link></Button>
                      {member && <Button asChild className="min-h-11"><Link href={`${base}/books/new`}>직접 등록하기</Link></Button>}
                    </div>
                  }
                />
              )
            )}
            {lastPage > 1 && (
              <nav aria-label="페이지" className="flex flex-wrap items-center justify-center gap-1">
                {page > 1 && <Link href={pageHref(page - 1)} prefetch={false} className={pageLink}>이전</Link>}
                {pageWindow(page, lastPage).map((n) => (
                  <Link
                    key={n}
                    href={pageHref(n)}
                    prefetch={false}
                    aria-current={n === page ? "page" : undefined}
                    className={cn(pageNumber, n === page && "bg-primary font-bold text-primary-foreground")}
                  >
                    {n}
                  </Link>
                ))}
                {page < lastPage && <Link href={pageHref(page + 1)} prefetch={false} className={pageLink}>다음</Link>}
              </nav>
            )}
          </>
        )}
      </main>
    </>
  );
}
