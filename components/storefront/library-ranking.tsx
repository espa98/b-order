import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Cover } from "@/components/storefront/book";
import type { LoanFilter } from "@/lib/data4library/filters";
import { getLoanRanking } from "@/lib/data4library/server";
import { DATA4LIBRARY_URL, type LoanBook } from "@/lib/data4library/types";
import type { Storefront } from "@/lib/store/storefront";

const formatTime = (iso: string) =>
  new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(iso));

function LoanRow({ book, href }: { book: LoanBook; href: string | null }) {
  return (
    <li className="flex gap-3 py-3">
      <span className="w-6 shrink-0 pt-1 text-center font-bold">{book.rank}</span>
      {href ? (
        <Link href={href} prefetch={false} tabIndex={-1} aria-hidden className="shrink-0 self-start">
          <Cover src={book.coverUrl} className="h-[6.9rem] w-[4.6rem]" />
        </Link>
      ) : (
        <Cover src={book.coverUrl} className="h-[6.9rem] w-[4.6rem]" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {href ? (
          <Link href={href} prefetch={false} className="relative block font-medium break-keep after:absolute after:inset-x-0 after:-inset-y-3">
            {book.title}
          </Link>
        ) : (
          <p className="font-medium break-keep">{book.title}</p>
        )}
        {book.subtitle && <p className="text-sm break-keep text-muted-foreground">{book.subtitle}</p>}
        {book.author && <p className="text-sm text-muted-foreground">{book.author}</p>}
        <p className="text-sm text-muted-foreground">{[book.publisher, book.publishYear].filter(Boolean).join(" · ")}</p>
        <p className="text-sm font-bold">대출 {book.loanCount.toLocaleString("ko-KR")}회</p>
        {book.category && <p className="text-xs text-muted-foreground">{book.category}</p>}
      </div>
    </li>
  );
}

/** 도서관 정보나루 인기대출 (방문자·멤버 공통, 서점 데이터는 읽지 않는다) */
export async function LoanRankingList({ front, filter }: { front: Storefront; filter: LoanFilter }) {
  const ranking = await getLoanRanking(front.slug, filter);
  if (!ranking) return <EmptyState message="인기대출 순위를 불러오지 못했어요" />;
  return (
    <div className="flex flex-col gap-2">
      {ranking.stale && (
        <p role="status" className="text-sm text-warn-foreground">
          새 순위를 불러오지 못해 {formatTime(ranking.fetchedAt)}에 갱신한 순위를 보여 드려요.
        </p>
      )}
      {ranking.books.length === 0 ? (
        <EmptyState message="표시할 순위가 없어요" />
      ) : (
        <ol className="divide-y">
          {ranking.books.map((book) => (
            <LoanRow key={`${book.rank}-${book.isbn13 ?? book.title}`} book={book} href={book.isbn13 ? `${front.base}/book/${book.isbn13}` : null} />
          ))}
        </ol>
      )}
      <p className="text-xs text-muted-foreground">
        출처:{" "}
        <a href={DATA4LIBRARY_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">
          도서관 정보나루
        </a>
        {" "}· 집계 기준 {ranking.basis} · 갱신 {formatTime(ranking.fetchedAt)}
      </p>
    </div>
  );
}
