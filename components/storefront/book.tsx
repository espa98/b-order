import Link from "next/link";
import { BookCode } from "@/components/book-code";
import { Chip } from "@/components/chip";
import { OrderButton } from "@/components/orders/order-button";
import { Price } from "@/components/price";
import { StockBadge } from "@/components/stock-badge";
import { Button } from "@/components/ui/button";
import type { MemberBook, StoreBook, VisitorBook } from "@/lib/books/types";
import type { View } from "./view-mode";

export function Cover({ src, className }: { src: string | null; className: string }) {
  if (!src) return <div aria-hidden className={`${className} shrink-0 rounded bg-muted`} />;
  // 예스24 이미지는 복사·저장하지 않고 원본 주소를 그대로 쓴다
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" className={`${className} shrink-0 rounded bg-muted object-cover`} />;
}

/** 읽기 전용 서점은 주문을 등록할 수 없다. canOrder가 없으면 비활성. */
export type OrderTarget = { slug: string; writable: boolean };

/** 콘텐츠는 서점에 등록한 도서로만 만든다 */
export function MemberActions({ target, bookCodes, isbn13, orderLabel = "주문", contentLabel = "콘텐츠", badge }: {
  /** [주문] 버튼 왼쪽에 놓을 배지(재고·미등록). 자리가 모자라면 [콘텐츠]만 아래로 내려간다. */
  badge?: React.ReactNode;
  target: OrderTarget;
  bookCodes: string[];
  isbn13: string | null;
  orderLabel?: string;
  contentLabel?: string;
}) {
  return (
    <div className={badge ? "flex flex-wrap items-center gap-2" : "flex gap-2"}>
      {badge}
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

type Row = { rank?: number; href: string | null; reason?: string; view?: View } & (
  | { viewer: "visitor"; book: VisitorBook }
  | { viewer: "member"; book: MemberBook; target: OrderTarget }
);

const storeBooksOf = (props: Row) => (props.viewer === "member" ? props.book.storeBooks : []);

/** 제목부터 정가까지 (목록·카드 공통) */
function BookInfo(props: Row) {
  const { href, book, reason } = props;
  const storeBooks = storeBooksOf(props);
  const single = storeBooks.length === 1 ? storeBooks[0] : null;
  return (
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
  );
}

/** 재고·미등록 배지와 주문·콘텐츠 버튼 (멤버만) */
function BookActions({ props, className, badgeBesideOrder }: { props: Row; className: string; badgeBesideOrder?: boolean }) {
  if (props.viewer !== "member") return <div className={className} />;
  const storeBooks = props.book.storeBooks;
  const single = storeBooks.length === 1 ? storeBooks[0] : null;
  const badge = single ? <Stock book={single} /> : storeBooks.length === 0 ? <Chip className="bg-neutral text-neutral-foreground">미등록</Chip> : null;
  const actions = { target: props.target, bookCodes: storeBooks.map((b) => b.bookCode), isbn13: props.book.isbn13 };
  // 카드: 배지가 [주문] 버튼 바로 왼쪽에 온다
  if (badgeBesideOrder) return <div className={className}><MemberActions {...actions} badge={badge} /></div>;
  return (
    <div className={className}>
      {badge}
      <MemberActions {...actions} />
    </div>
  );
}

/** 같은 ISBN의 서점 도서가 여러 건일 때 건별 판매가·재고 */
function StoreVariants({ props, className }: { props: Row; className: string }) {
  const storeBooks = storeBooksOf(props);
  if (storeBooks.length <= 1) return null;
  const { book } = props;
  return (
    <ul aria-label={`${book.title} 서점 도서`} className={className}>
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
  );
}

/** 목록(view 없음·"list") 또는 카드("card") 한 건. 검색 결과·순위·AI 검색 공통 (L-01, L-02, L-03) */
export function BookRow(props: Row) {
  return props.view === "card" ? <BookCard {...props} /> : <BookListItem {...props} />;
}

function BookListItem(props: Row) {
  const { rank, href, book } = props;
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
          <BookInfo {...props} />
          <BookActions props={props} className="order-first flex flex-wrap items-center gap-2 md:order-none md:justify-end md:self-start md:shrink-0" />
        </div>
      </div>
      <StoreVariants props={props} className="ml-8 flex flex-col gap-1" />
    </li>
  );
}

function BookCard(props: Row) {
  const { rank, href, book } = props;
  const cover = <Cover src={book.coverUrl} className="aspect-[2/3] w-full" />;
  return (
    <li className="card flex min-w-0 flex-col gap-2 p-3">
      <div className="relative">
        {href ? (
          <Link href={href} prefetch={false} tabIndex={-1} aria-hidden className="block">{cover}</Link>
        ) : (
          cover
        )}
        {rank !== undefined && (
          <span className="absolute top-1 left-1 min-w-7 rounded bg-primary px-2 text-center text-sm font-bold text-primary-foreground">{rank}</span>
        )}
      </div>
      <BookInfo {...props} />
      <BookActions props={props} className="mt-auto" badgeBesideOrder />
      <StoreVariants props={props} className="flex flex-col gap-1" />
    </li>
  );
}

/** 목록은 구분선, 카드는 격자. ordered면 순위 번호가 의미 있는 <ol> */
export function BookList({ view, label, ordered, children }: { view: View; label?: string; ordered?: boolean; children: React.ReactNode }) {
  const className = view === "card" ? "grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4" : "divide-y";
  return ordered ? <ol aria-label={label} className={className}>{children}</ol> : <ul aria-label={label} className={className}>{children}</ul>;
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
