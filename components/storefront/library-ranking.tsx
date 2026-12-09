import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Cover } from "@/components/storefront/book";
import type { LoanFilter } from "@/lib/data4library/filters";
import { getLoanRanking } from "@/lib/data4library/server";
import { DATA4LIBRARY_URL, type LoanBook } from "@/lib/data4library/types";
import type { Storefront } from "@/lib/store/storefront";
import { BookList } from "./book";
import type { View } from "./view-mode";

const formatTime = (iso: string) =>
  new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(iso));

function LoanInfo({ book, href }: { book: LoanBook; href: string | null }) {
  return (
    <>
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
    </>
  );
}

function LoanRow({ book, href, view }: { book: LoanBook; href: string | null; view: View }) {
  const cover = <Cover src={book.coverUrl} className={view === "card" ? "aspect-[2/3] w-full" : "h-[6.9rem] w-[4.6rem]"} />;
  const linked = href ? <Link href={href} prefetch={false} tabIndex={-1} aria-hidden className="block shrink-0 self-start">{cover}</Link> : cover;
  if (view === "card") {
    return (
      <li className="card flex min-w-0 flex-col gap-2 p-3">
        <div className="relative">
          {linked}
          <span className="absolute top-1 left-1 min-w-7 rounded bg-primary px-2 text-center text-sm font-bold text-primary-foreground">{book.rank}</span>
        </div>
        <div className="flex min-w-0 flex-col gap-1"><LoanInfo book={book} href={href} /></div>
      </li>
    );
  }
  return (
    <li className="flex gap-3 py-3">
      <span className="w-6 shrink-0 pt-1 text-center font-bold">{book.rank}</span>
      {linked}
      <div className="flex min-w-0 flex-1 flex-col gap-1"><LoanInfo book={book} href={href} /></div>
    </li>
  );
}

/** 도서관 정보나루 인기대출 (방문자·멤버 공통, 서점 데이터는 읽지 않는다) */
export async function LoanRankingList({ front, filter, view }: { front: Storefront; filter: LoanFilter; view: View }) {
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
        <BookList view={view} ordered>
          {ranking.books.map((book) => (
            <LoanRow key={`${book.rank}-${book.isbn13 ?? book.title}`} book={book} view={view} href={book.isbn13 ? `${front.base}/book/${book.isbn13}` : null} />
          ))}
        </BookList>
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
