import { Suspense } from "react";
import { NoticeBanner } from "@/components/notice-banner";
import { SetupChecklist } from "@/components/setup-checklist";
import { ClosedStore } from "@/components/storefront/closed-store";
import { StoreHeader } from "@/components/storefront/header";
import { OrderSummary } from "@/components/storefront/order-summary";
import { parseTab, RankingList, RankingSkeleton, RankingTabs } from "@/components/storefront/ranking";
import { SearchForm } from "@/components/storefront/search-form";
import { TransferBanner } from "@/components/transfer-banner";
import { loadStorefront } from "@/lib/store/storefront";

// L-01 랜딩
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
      {front.member && <NoticeBanner />}
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4">
        {front.member && <TransferBanner context={front.member} />}
        {front.member?.role === "owner" && <SetupChecklist storeId={front.member.store.id} slug={front.member.store.slug} />}
        {front.member && <OrderSummary member={front.member} base={front.base} />}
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
