import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { ExternalErrorBanner } from "@/components/external-error-banner";
import { BookRow, Yes24Source } from "@/components/storefront/book";
import { ClosedStore } from "@/components/storefront/closed-store";
import { StoreHeader } from "@/components/storefront/header";
import { SearchForm } from "@/components/storefront/search-form";
import { Button } from "@/components/ui/button";
import { classifyQuery, MAX_QUERY_LENGTH, type SearchQuery } from "@/lib/books/query";
import { searchForMember, searchForVisitor, type Yes24Source as Source } from "@/lib/books/search";
import { storeBookRepo } from "@/lib/books/store-repo";
import { eRate } from "@/lib/messages";
import { loadStorefront, type Storefront } from "@/lib/store/storefront";
import { createRateLimiter } from "@/lib/yes24/rate-limit";
import { yes24Detail, yes24Search } from "@/lib/yes24/server";
import { PAGE_SIZE } from "@/lib/yes24/types";

export const metadata = { robots: { index: false } };

// 방문자 검색은 IP당 분당 20회 (F-LAND-02)
const visitorLimit = createRateLimiter(20);
const MAX_PAGE = 50;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

async function search({ slug, base, member }: Storefront, query: SearchQuery, q: string, page: number, storeOnly: boolean) {
  const source: Source = {
    search: (text, p) => yes24Search(slug, text, p),
    detail: (isbn13) => yes24Detail(slug, isbn13),
  };
  const href = (isbn13: string | null) => (isbn13 ? `${base}/book/${isbn13}?q=${encodeURIComponent(q)}` : null);

  if (member) {
    const result = await searchForMember(source, await storeBookRepo(member.store.id), query, page, storeOnly);
    const rows = result.books.map((book) => <BookRow key={book.key} viewer="member" book={book} href={href(book.isbn13)} target={{ slug, writable: member.writable }} />);
    return { ...result, rows };
  }
  const result = await searchForVisitor(source, query, page);
  const rows = result.books.map((book) => <BookRow key={book.key} viewer="visitor" book={book} href={href(book.isbn13)} />);
  return { ...result, rows };
}

// L-02 검색 결과
export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string | string[]; page?: string; store?: string }>;
}) {
  const front = await loadStorefront((await params).slug);
  if (!front.store.is_open) return <ClosedStore {...front} />;
  const { base, member } = front;

  const raw = await searchParams;
  const q = first(raw.q).trim().slice(0, MAX_QUERY_LENGTH);
  if (!q) redirect(base);
  const page = Math.min(Math.max(Math.trunc(Number(raw.page)) || 1, 1), MAX_PAGE);
  const storeOnly = !!member && raw.store === "1";

  let retryAfter = 0;
  if (!member) {
    const h = await headers();
    retryAfter = visitorLimit(h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown");
  }
  const result = retryAfter
    ? null
    : await search(front, classifyQuery(q, member ? "member" : "visitor"), q, page, storeOnly);

  const pageHref = (p: number) =>
    `${base}/search?${new URLSearchParams({ q, page: String(p), ...(storeOnly ? { store: "1" } : {}) })}`;
  const lastPage = result ? Math.min(Math.ceil(result.total / PAGE_SIZE), MAX_PAGE) : 0;
  const pageLink = "inline-flex min-h-11 items-center px-3 underline";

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
              <p className="text-sm text-muted-foreground">‘{q}’ 검색 결과 {result.total.toLocaleString("ko-KR")}권</p>
            )}
            {result.rows.length > 0 ? (
              <>
                <ul className="divide-y">{result.rows}</ul>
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
              <nav aria-label="페이지" className="flex items-center justify-center gap-4">
                {page > 1 && <Link href={pageHref(page - 1)} prefetch={false} className={pageLink}>이전</Link>}
                <span className="text-sm">{page} / {lastPage}</span>
                {page < lastPage && <Link href={pageHref(page + 1)} prefetch={false} className={pageLink}>다음</Link>}
              </nav>
            )}
          </>
        )}
      </main>
    </>
  );
}
