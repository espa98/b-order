import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { storeBookRepo } from "@/lib/books/store-repo";
import { toVisitorBook, withStoreBooks } from "@/lib/books/view";
import type { Storefront } from "@/lib/store/storefront";
import { cn } from "@/lib/utils";
import { getRanking, yes24Categories } from "@/lib/yes24/server";
import { type RankingKind, type Yes24Book } from "@/lib/yes24/types";
import { BookList, BookRow, Yes24Source } from "./book";
import type { View } from "./view-mode";
import type { LoanFilter } from "@/lib/data4library/filters";
import { LoanRankingList } from "./library-ranking";

/** 예스24 순위 종류에 도서관 정보나루 인기대출("library")을 더한 탭 */
export type TabKind = RankingKind | "library";

const TABS: [TabKind, string][] = [["realtime", "실시간"], ["daily", "일별"], ["monthly", "월별"], ["steady", "스테디셀러"], ["new", "신간"], ["library", "도서관 인기대출"]];

export const parseTab = (value: unknown): TabKind => TABS.find(([kind]) => kind === value)?.[0] ?? "realtime";

const tabClass = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm whitespace-nowrap";

/** active가 null이면 아직 아무 탭도 고르지 않은 상태(멤버의 첫 화면) */
export function RankingTabs({ base, active, viewParam }: { base: string; active: TabKind | null; viewParam?: View }) {
  const tab = ([kind, label]: [TabKind, string]) => (
    <Link
      key={kind}
      href={`${base}?tab=${kind}${viewParam ? `&view=${viewParam}` : ""}`}
      scroll={false}
      prefetch={false}
      aria-current={kind === active ? "page" : undefined}
      className={cn(tabClass, kind === active && "bg-primary text-primary-foreground")}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="순위 종류" className="flex flex-wrap gap-2">
      {TABS.map(tab)}
    </nav>
  );
}

const formatTime = (iso: string) =>
  new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(iso));

/** 판매가·재고는 멤버일 때만 읽는다 */
async function rankingRows({ base, member }: Storefront, books: Yes24Book[], view: View) {
  const href = (isbn13: string | null) => (isbn13 ? `${base}/book/${isbn13}` : null);
  if (!member) {
    return books.map(toVisitorBook).map((book, i) => (
      <BookRow key={book.key} view={view} viewer="visitor" book={book} rank={i + 1} href={href(book.isbn13)} />
    ));
  }
  const repo = await storeBookRepo(member.store.id);
  const isbns = books.flatMap((b) => b.isbn13 ?? []);
  const records = isbns.length ? await repo.byIsbns(isbns) : [];
  return withStoreBooks(books, records).map((book, i) => (
    <BookRow key={book.key} view={view} viewer="member" book={book} rank={i + 1} href={href(book.isbn13)} target={{ slug: member.store.slug, writable: member.writable }} />
  ));
}

export async function RankingList({ front, kind, category, loan, view }: { front: Storefront; kind: TabKind; category: string; loan: LoanFilter; view: View }) {
  if (kind === "library") return <LoanRankingList front={front} filter={loan} view={view} />;
  const { slug, base } = front;
  // 분야 필터는 스테디셀러·신간에만 (FR-L10)
  const categories = kind === "steady" || kind === "new" ? await yes24Categories(slug) : [];
  const selected = categories.some((c) => c.id === category) ? category : "all";
  const ranking = await getRanking(slug, kind, selected);
  const rows = ranking && (await rankingRows(front, ranking.books, view));

  return (
    <div className="flex flex-col gap-2">
      {categories.length > 0 && (
        <form action={base} className="flex items-center gap-2">
          <input type="hidden" name="tab" value={kind} />
          <label htmlFor="ranking-category" className="text-sm">분야</label>
          <select key={selected} id="ranking-category" name="category" defaultValue={selected} className="min-h-11 min-w-0 rounded-lg border bg-card px-2 text-base">
            <option value="all">전체</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <Button type="submit" variant="outline" className="min-h-11">적용</Button>
        </form>
      )}
      {!ranking ? (
        <EmptyState message="순위를 불러오지 못했어요" />
      ) : (
        <>
          {ranking.stale && (
            <p role="status" className="text-sm text-warn-foreground">
              새 순위를 불러오지 못해 {formatTime(ranking.fetchedAt)}에 갱신한 순위를 보여 드려요.
            </p>
          )}
          {ranking.books.length === 0 ? <EmptyState message="표시할 순위가 없어요" /> : <BookList view={view} ordered>{rows}</BookList>}
          <Yes24Source>
            {" "}· 집계 기준 {ranking.basis} · 갱신 {formatTime(ranking.fetchedAt)}
          </Yes24Source>
        </>
      )}
    </div>
  );
}

export function RankingSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">순위를 불러오는 중</span>
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />
      ))}
    </div>
  );
}
