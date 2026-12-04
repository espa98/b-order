import { Suspense } from "react";
import { ClosedStore } from "@/components/storefront/closed-store";
import { StoreHeader } from "@/components/storefront/header";
import { parseTab, RankingList, RankingSkeleton, RankingTabs } from "@/components/storefront/ranking";
import { SearchForm } from "@/components/storefront/search-form";
import { loadStorefront } from "@/lib/store/storefront";

// L-01 랜딩. AI 검색 버튼과 내 주문 현황 요약은 8단계.
export default async function StoreLandingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string; category?: string }>;
}) {
  const front = await loadStorefront((await params).slug);
  if (!front.store.is_open) return <ClosedStore {...front} />;

  const { tab, category = "all" } = await searchParams;
  const kind = parseTab(tab);

  return (
    <>
      <StoreHeader {...front} />
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4">
        <SearchForm base={front.base} member={!!front.member} />
        <section aria-labelledby="ranking-title" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="ranking-title" className="text-lg font-bold">베스트셀러</h2>
            <RankingTabs base={front.base} active={kind} />
          </div>
          <Suspense key={`${kind}-${category}`} fallback={<RankingSkeleton />}>
            <RankingList front={front} kind={kind} category={String(category)} />
          </Suspense>
        </section>
      </main>
    </>
  );
}
