import Link from "next/link";
import { headers } from "next/headers";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BookCode } from "@/components/book-code";
import { BookLoanInfoSection } from "@/components/storefront/book-loan-info";
import { LibraryFinder } from "@/components/storefront/library-finder";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { ExternalErrorBanner } from "@/components/external-error-banner";
import { Price } from "@/components/price";
import { Cover, MemberActions, Stock, Yes24Source, type OrderTarget } from "@/components/storefront/book";
import { ClosedStore } from "@/components/storefront/closed-store";
import { StoreHeader } from "@/components/storefront/header";
import { Button } from "@/components/ui/button";
import { detailForMember, detailForVisitor, type Yes24Source as Source } from "@/lib/books/search";
import { storeBookRepo } from "@/lib/books/store-repo";
import type { StoreBook, VisitorBook } from "@/lib/books/types";
import { parseLoanFilter } from "@/lib/data4library/filters";
import { E_NOTFOUND, eRate } from "@/lib/messages";
import { loadStorefront } from "@/lib/store/storefront";
import { createRateLimiter } from "@/lib/yes24/rate-limit";
import { yes24Detail, yes24Search } from "@/lib/yes24/server";

// 방문자의 상세 조회는 IP당 분당 20회(검색과 같은 기준). 상세 한 번이 공용 키 호출 여러 건이 된다.
const visitorLimit = createRateLimiter(20);

// L-04 도서 상세
export default async function BookDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; isbn: string }>;
  searchParams: Promise<{ q?: string; code?: string; region?: string; lpage?: string }>;
}) {
  const { slug: rawSlug, isbn } = await params;
  const front = await loadStorefront(rawSlug);
  if (!front.store.is_open) return <ClosedStore {...front} />;
  if (!/^\d{13}$/.test(isbn)) notFound();
  const { slug, base, member } = front;
  const { q, code, region: rawRegion, lpage } = await searchParams;
  const { region } = parseLoanFilter(rawRegion, "");
  const libraryPage = Math.min(Math.max(Math.trunc(Number(lpage)) || 1, 1), 50);

  const source: Source = {
    search: (query, page) => yes24Search(slug, query, page),
    detail: (isbn13) => yes24Detail(slug, isbn13),
  };

  let retryAfter = 0;
  if (!member) {
    const h = await headers();
    retryAfter = visitorLimit(h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown");
  }
  if (retryAfter) {
    return (
      <>
        <StoreHeader {...front} />
        <main className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4">
          <p role="alert">{eRate(retryAfter)}</p>
        </main>
      </>
    );
  }

  // 방문자 분기는 서점 도서를 읽지 않는다
  const memberData = member ? await detailForMember(source, await storeBookRepo(member.store.id), isbn) : null;
  const { book, externalError } = memberData ?? (await detailForVisitor(source, isbn));
  // 판매가는 멤버에게만 넘긴다. 서점 도서가 여럿이면 선택한 도서 코드, 없으면 한 건일 때만.
  const storeBooks = memberData?.book?.storeBooks ?? [];
  const salePrice = (storeBooks.find((b) => b.bookCode === code) ?? (storeBooks.length === 1 ? storeBooks[0] : null))?.price ?? null;

  return (
    <>
      <StoreHeader {...front} />
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4">
        <Link
          href={q ? `${base}/search?q=${encodeURIComponent(q)}` : base}
          prefetch={false}
          className="inline-flex min-h-11 w-fit items-center text-sm"
        >
          ← {q ? "검색 결과" : "랜딩"}
        </Link>
        {externalError && <ExternalErrorBanner />}
        {book ? <BookInfo book={book} salePrice={salePrice} /> : !externalError && <EmptyState message={E_NOTFOUND} />}
        {memberData?.book && (
          <MemberSection
            storeBooks={memberData.book.storeBooks}
            listPrice={memberData.book.listPrice}
            selectedCode={code}
            waitingOrders={memberData.waitingOrders}
            restockWatches={memberData.restockWatches}
            ordersHref={`${base}/orders?status=awaiting_stock`}
            target={{ slug, writable: member!.writable }}
            isbn13={isbn}
          />
        )}
        {book && (book.introduction || book.toc) && <BookContent introduction={book.introduction} toc={book.toc} />}
        {/* 정보나루 응답이 느려도 도서 정보는 먼저 보이게 따로 스트리밍한다 */}
        {book && (
          <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">도서관 대출 정보를 불러오는 중…</p>}>
            <BookLoanInfoSection slug={slug} base={base} isbn13={isbn} />
          </Suspense>
        )}
        {book && (
          <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">소장 도서관을 불러오는 중…</p>}>
            <LibraryFinder
              slug={slug}
              base={base}
              isbn13={isbn}
              region={region}
              page={libraryPage}
              keep={{ ...(q ? { q } : {}), ...(code ? { code } : {}) }}
            />
          </Suspense>
        )}
        {book?.yes24Url && <Yes24Source />}
      </main>
    </>
  );
}

function BookInfo({ book, salePrice }: { book: VisitorBook; salePrice: number | null }) {
  // 제목, 부제목, 저자, 출판사, 출간일, 리뷰평점, 정가/판매가 순서
  const facts = [
    ["저자", book.author],
    ["출판사", book.publisher],
    ["출간일", book.publishDate],
    ["리뷰평점", book.rating ? `★ ${book.rating}` : null],
  ];
  return (
    <article className="flex flex-col gap-4 sm:flex-row">
      <Cover src={book.coverUrl} className="h-60 w-40 self-center sm:self-start" />
      <div className="flex min-w-0 flex-col gap-2">
        <h2 className="text-xl font-bold break-keep">{book.title}</h2>
        {book.subtitle && <p className="break-keep text-muted-foreground">{book.subtitle}</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {facts.map(
            ([label, value]) =>
              value && (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ),
          )}
          <dt className="text-muted-foreground">{salePrice === null ? "정가" : "정가/판매가"}</dt>
          <dd className="font-bold">
            {salePrice === null ? (
              <Price viewer="visitor" listPrice={book.listPrice} />
            ) : (
              <>
                <s className="font-normal text-muted-foreground"><Price viewer="visitor" listPrice={book.listPrice} /></s>
                {" / "}
                <Price viewer="visitor" listPrice={salePrice} />
              </>
            )}
          </dd>
        </dl>
        {book.yes24Url && (
          <Button asChild variant="outline" className="min-h-11 w-fit">
            <a href={book.yes24Url} target="_blank" rel="noreferrer">예스24에서 보기</a>
          </Button>
        )}
      </div>
    </article>
  );
}

/** 예스24 책 소개·목차 (화면 표시용, 저장하지 않는다) */
function BookContent({ introduction, toc }: { introduction?: string | null; toc?: string | null }) {
  return (
    <section aria-label="책 소개와 목차" className="flex flex-col gap-4">
      {introduction && (
        <div className="flex flex-col gap-1">
          <h3 className="font-bold">책소개</h3>
          <p className="text-sm leading-relaxed break-keep whitespace-pre-line">{introduction}</p>
        </div>
      )}
      {toc && (
        <div className="flex flex-col gap-1">
          <h3 className="font-bold">목차</h3>
          <p className="text-sm leading-relaxed whitespace-pre-line">{toc}</p>
        </div>
      )}
    </section>
  );
}

function MemberSection({
  storeBooks,
  listPrice,
  selectedCode,
  waitingOrders,
  restockWatches,
  ordersHref,
  target,
  isbn13,
}: {
  storeBooks: StoreBook[];
  listPrice: number | null;
  selectedCode?: string;
  waitingOrders: number;
  restockWatches: number;
  ordersHref: string;
  target: OrderTarget;
  isbn13: string;
}) {
  return (
    <section aria-labelledby="store-books" className="flex flex-col gap-3">
      <h3 id="store-books" className="font-bold">이 서점의 도서</h3>
      {storeBooks.length === 0 ? (
        <p className="text-sm">
          <Price viewer="member" listPrice={listPrice} price={null} />
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {storeBooks.map((b) => (
            <li
              key={b.id}
              className={`flex flex-col gap-2 rounded-lg border bg-card p-3 ${b.bookCode === selectedCode ? "border-primary" : ""}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <BookCode code={b.bookCode} variantLabel={b.variantLabel} />
                <Stock book={b} />
              </div>
              <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <div className="flex gap-1">
                  <dt className="text-muted-foreground">판매가</dt>
                  <dd><Price viewer="member" listPrice={listPrice} price={b.price} /></dd>
                </div>
                {([["보유", b.onHand], ["예약", b.reserved], ["가용", b.available]] as const).map(([label, value]) => (
                  <div key={label} className="flex gap-1">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              {b.tags.length > 0 && (
                <p className="flex flex-wrap gap-1">
                  {b.tags.map((tag) => <Chip key={tag} className="bg-muted">#{tag}</Chip>)}
                </p>
              )}
              {b.memo && (
                <p className="text-sm whitespace-pre-wrap">
                  <span className="text-muted-foreground">내부 메모 </span>
                  {b.memo}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="flex flex-wrap items-center gap-x-4 text-sm">
        <Link href={ordersHref} className="inline-flex min-h-11 items-center underline">기다리는 주문 {waitingOrders}건</Link>
        <span>입고 안내 대상 {restockWatches}명</span>
      </p>
      <MemberActions
        target={target}
        bookCodes={storeBooks.map((b) => b.bookCode)}
        isbn13={isbn13}
        orderLabel="주문 등록"
        contentLabel="콘텐츠 작성"
      />
    </section>
  );
}
