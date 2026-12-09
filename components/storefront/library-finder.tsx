import Link from "next/link";
import { LibraryAvailability } from "@/components/storefront/library-availability";
import { LibraryRegionForm } from "@/components/storefront/library-region";
import { LOAN_REGIONS } from "@/lib/data4library/filters";
import { libraryRateLimit } from "@/lib/data4library/rate";
import { findLibraries } from "@/lib/data4library/server";
import { DATA4LIBRARY_URL, LIBRARY_PAGE_SIZE } from "@/lib/data4library/types";
import { eRate } from "@/lib/messages";

const MAX_PAGE = 50;
const pageNumbers = (current: number, last: number) => {
  const start = Math.max(1, Math.min(current - 2, last - 4));
  return Array.from({ length: Math.min(5, last) }, (_, i) => start + i);
};

/** 도서 상세의 "소장 도서관 찾기": 지역을 고르면 그 책을 소장한 도서관을 보여 준다. 방문자·멤버 공통, 서점 데이터는 읽지 않는다. */
export async function LibraryFinder({ slug, base, isbn13, region, page, keep }: {
  slug: string; base: string; isbn13: string; region: string; page: number; keep: Record<string, string>;
}) {
  const action = `${base}/book/${isbn13}`;
  const regionName = LOAN_REGIONS.find(([code]) => code === region)?.[1];

  let body: React.ReactNode = <p className="text-sm text-muted-foreground">지역을 고르면 이 책을 소장한 도서관을 보여 드려요.</p>;
  if (regionName) {
    const wait = await libraryRateLimit();
    if (wait) {
      body = <p role="alert" className="text-sm">{eRate(wait)}</p>;
    } else {
      const result = await findLibraries(slug, isbn13, region, page).catch(() => null);
      if (!result) {
        body = <p role="alert" className="text-sm">도서관 정보를 불러오지 못했어요.</p>;
      } else if (result.total === 0 || result.libraries.length === 0) {
        body = <p className="text-sm">{regionName}에서 이 책을 소장한 도서관을 찾지 못했어요.</p>;
      } else {
        const last = Math.min(Math.ceil(result.total / LIBRARY_PAGE_SIZE), MAX_PAGE);
        const href = (p: number) => `${action}?${new URLSearchParams({ ...keep, region, lpage: String(p) })}`;
        body = (
          <>
            <p className="text-sm text-muted-foreground">{regionName} {result.total.toLocaleString("ko-KR")}곳에 있어요</p>
            <ul className="divide-y">
              {result.libraries.map((lib) => (
                <li key={lib.code} className="flex flex-col gap-1 py-3">
                  {lib.homepage ? (
                    <a href={lib.homepage} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-medium break-keep underline-offset-2 hover:underline">{lib.name}</a>
                  ) : (
                    <p className="font-medium break-keep">{lib.name}</p>
                  )}
                  {lib.address && <p className="text-sm text-muted-foreground">{lib.address}</p>}
                  <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                    {lib.tel && <a href={`tel:${lib.tel}`} className="inline-flex min-h-11 items-center underline">{lib.tel}</a>}
                    {lib.operatingTime && <span>운영 {lib.operatingTime}</span>}
                    {lib.closed && <span className="break-keep">휴관 {lib.closed}</span>}
                  </p>
                  <LibraryAvailability slug={slug} libCode={lib.code} isbn13={isbn13} />
                </li>
              ))}
            </ul>
            {last > 1 && (
              <nav aria-label="도서관 목록 페이지" className="flex flex-wrap items-center justify-center gap-1">
                {page > 1 && <Link href={href(page - 1)} prefetch={false} scroll={false} className="inline-flex min-h-11 items-center px-2 text-sm">이전</Link>}
                {pageNumbers(page, last).map((n) => (
                  <Link
                    key={n}
                    href={href(n)}
                    prefetch={false}
                    scroll={false}
                    aria-current={n === page ? "page" : undefined}
                    className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-2 text-sm ${n === page ? "bg-primary font-bold text-primary-foreground" : ""}`}
                  >
                    {n}
                  </Link>
                ))}
                {page < last && <Link href={href(page + 1)} prefetch={false} scroll={false} className="inline-flex min-h-11 items-center px-2 text-sm">다음</Link>}
              </nav>
            )}
          </>
        );
      }
    }
  }

  return (
    <section aria-labelledby="library-finder" className="flex flex-col gap-3">
      <h3 id="library-finder" className="font-bold">소장 도서관 찾기</h3>
      <LibraryRegionForm action={action} region={regionName ? region : ""} keep={keep} />
      {body}
      <p className="text-xs text-muted-foreground">
        출처:{" "}
        <a href={DATA4LIBRARY_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">도서관 정보나루</a>
        {" "}· 소장 여부는 정보나루가 받은 시점 기준이라 방문 전 도서관에 확인해 주세요.
      </p>
    </section>
  );
}
