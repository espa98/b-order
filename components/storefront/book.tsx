import Link from "next/link";
import { BookCode } from "@/components/book-code";
import { Chip } from "@/components/chip";
import { OrderButton } from "@/components/orders/order-button";
import { Price } from "@/components/price";
import { StockBadge } from "@/components/stock-badge";
import { Button } from "@/components/ui/button";
import type { MemberBook, StoreBook, VisitorBook } from "@/lib/books/types";

export function Cover({ src, className }: { src: string | null; className: string }) {
  if (!src) return <div aria-hidden className={`${className} shrink-0 rounded bg-muted`} />;
  // 예스24 이미지는 복사·저장하지 않고 원본 주소를 그대로 쓴다
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" className={`${className} shrink-0 rounded bg-muted object-cover`} />;
}

/** 읽기 전용 서점은 주문을 등록할 수 없다. canOrder가 없으면 비활성. */
export type OrderTarget = { slug: string; writable: boolean };

/** 콘텐츠는 서점에 등록한 도서로만 만든다 */
export function MemberActions({ target, bookCodes, isbn13, orderLabel = "주문", contentLabel = "콘텐츠" }: {
  target: OrderTarget;
  bookCodes: string[];
  isbn13: string | null;
  orderLabel?: string;
  contentLabel?: string;
}) {
  return (
    <div className="flex gap-2">
      {target.writable ? (
        <OrderButton slug={target.slug} bookCodes={bookCodes} isbn13={isbn13} label={orderLabel} />
      ) : (
        <Button type="button" disabled title="읽기 전용" className="min-h-11 min-w-16">{orderLabel}</Button>
      )}
      {target.writable && bookCodes.length > 0 ? (
        <OrderButton slug={target.slug} bookCodes={bookCodes} isbn13={isbn13} label={contentLabel} to="contents" variant="outline" />
      ) : (
        <Button type="button" disabled title={target.writable ? "도서를 먼저 등록해 주세요" : "읽기 전용"} variant="outline" className="min-h-11 min-w-16">{contentLabel}</Button>
      )}
    </div>
  );
}

export function Stock({ book }: { book: StoreBook }) {
  return <StockBadge onHand={book.onHand} available={book.available} safetyStock={book.safetyStock} />;
}

type Row = { rank?: number; href: string | null; reason?: string } & (
  | { viewer: "visitor"; book: VisitorBook }
  | { viewer: "member"; book: MemberBook; target: OrderTarget }
);

/** 검색 결과·순위 공통 한 줄 (L-01, L-02) */
export function BookRow(props: Row) {
  const { rank, href, book, reason } = props;
  const storeBooks = props.viewer === "member" ? props.book.storeBooks : [];
  const single = storeBooks.length === 1 ? storeBooks[0] : null;

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex gap-3">
        {rank !== undefined && <span className="w-6 shrink-0 pt-1 text-center font-bold">{rank}</span>}
        {href ? (
          // 제목 링크와 같은 곳으로 가므로 키보드·스크린리더에는 중복으로 잡히지 않게 한다
          <Link href={href} prefetch={false} tabIndex={-1} aria-hidden className="shrink-0 self-start">
            <Cover src={book.coverUrl} className="h-[6.9rem] w-[4.6rem]" />
          </Link>
        ) : (
          <Cover src={book.coverUrl} className="h-[6.9rem] w-[4.6rem]" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1 md:flex-row md:items-start md:justify-between md:gap-4">
          <div className="min-w-0">
            {href ? (
              <Link href={href} prefetch={false} className="relative block font-medium break-keep after:absolute after:inset-x-0 after:-inset-y-3">
                {book.title}
              </Link>
            ) : (
              <p className="font-medium break-keep">{book.title}</p>
            )}
            {book.subtitle && <p className="text-sm break-keep text-muted-foreground">{book.subtitle}</p>}
            {book.author && <p className="text-sm text-muted-foreground">{book.author}</p>}
            <p className="text-sm text-muted-foreground">{[book.publisher, book.publishDate].filter(Boolean).join(" · ")}</p>
            {book.rating ? (
              <p className="text-sm text-muted-foreground">
                <span aria-hidden>★</span> {book.rating}
                <span className="sr-only">리뷰 평점 {book.rating}점</span>
              </p>
            ) : null}
            <p className="text-sm font-bold">
              정가{" "}
              {single && book.listPrice !== null ? (
                <s className="font-normal text-muted-foreground"><Price viewer="visitor" listPrice={book.listPrice} /></s>
              ) : (
                <Price viewer="visitor" listPrice={book.listPrice} />
              )}
              {single && (
                <>
                  <span className="font-normal text-muted-foreground"> · </span>판매가 <Price viewer="visitor" listPrice={single.price} />
                </>
              )}
            </p>
            {reason && <p className="text-sm break-keep">{reason}</p>}
            {props.viewer === "member" && (
              <p className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
                {props.book.storeOnly && <Chip className="border border-border">매장 등록 도서</Chip>}
                {storeBooks.length > 1 && `같은 ISBN 서점 도서 ${storeBooks.length}건`}
                {single && <BookCode code={single.bookCode} variantLabel={single.variantLabel} />}
              </p>
            )}
          </div>
          <div className="order-first flex flex-wrap items-center gap-2 md:order-none md:justify-end md:self-start md:shrink-0">
            {props.viewer === "member" && (
              <>
                {single ? (
                  <Stock book={single} />
                ) : (
                  storeBooks.length === 0 && <Chip className="bg-neutral text-neutral-foreground">미등록</Chip>
                )}
                <MemberActions target={props.target} bookCodes={storeBooks.map((b) => b.bookCode)} isbn13={book.isbn13} />
              </>
            )}
          </div>
        </div>
      </div>
      {storeBooks.length > 1 && (
        <ul aria-label={`${book.title} 서점 도서`} className="ml-8 flex flex-col gap-1">
          {storeBooks.map((storeBook) => (
            <li key={storeBook.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2">
              <BookCode code={storeBook.bookCode} variantLabel={storeBook.variantLabel} />
              <span className="flex items-center gap-2">
                <Price viewer="member" listPrice={book.listPrice} price={storeBook.price} />
                <Stock book={storeBook} />
                {props.viewer === "member" && props.target.writable && (
                  <OrderButton slug={props.target.slug} bookCodes={[storeBook.bookCode]} isbn13={book.isbn13} />
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function Yes24Source({ children }: { children?: React.ReactNode }) {
  return (
    <p className="text-xs text-muted-foreground">
      출처:{" "}
      <a href="https://www.yes24.com" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">
        예스24
      </a>
      {children}
    </p>
  );
}
