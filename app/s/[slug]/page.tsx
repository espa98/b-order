import { Suspense } from "react";
import { NoticeBanner } from "@/components/notice-banner";
import { SetupChecklist } from "@/components/setup-checklist";
import { ClosedStore } from "@/components/storefront/closed-store";
import { StoreHeader } from "@/components/storefront/header";
import { OrderSummary } from "@/components/storefront/order-summary";
import { parseTab, RankingList, RankingSkeleton, RankingTabs } from "@/components/storefront/ranking";
import { LoanFilterForm } from "@/components/storefront/loan-filter";
import { parseView } from "@/components/storefront/view-mode";
import { currentView } from "@/components/storefront/view-mode-server";
import { ViewToggle } from "@/components/storefront/view-toggle";
import { SearchForm } from "@/components/storefront/search-form";
import { TransferBanner } from "@/components/transfer-banner";
import { loanFilterKey, parseLoanFilter } from "@/lib/data4library/filters";
import { loadStorefront } from "@/lib/store/storefront";

// L-01 랜딩
export default async function StoreLandingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string; category?: string; region?: string; age?: string; view?: string }>;
}) {
  const front = await loadStorefront((await params).slug);
  if (!front.store.is_open) return <ClosedStore {...front} />;

  const { tab, category = "all", region, age, view: rawView } = await searchParams;
  // 방문자는 실시간 순위를 바로 보여 주고, 멤버(대표·직원)의 홈은 업무 화면이라 탭을 눌렀을 때만 순위를 불러온다
  const kind = tab ? parseTab(tab) : front.member ? null : "realtime";
  const loan = parseLoanFilter(region, age);
  const view = await currentView(rawView);
  // 주소에 view가 있으면 탭 링크에도 이어 붙인다
  const viewParam = parseView(rawView);
  const viewHref = (v: string) => `${front.base}?${new URLSearchParams({ ...(kind ? { tab: kind } : {}), ...(String(category) !== "all" ? { category: String(category) } : {}), ...(loan.region ? { region: loan.region } : {}), ...(loan.age ? { age: loan.age } : {}), view: v })}`;

  return (
    <>
      <StoreHeader {...front} />
      {/* async 서버 컴포넌트는 <X />가 아니라 await로 부른다. 자식으로 두면 나중에 도착하는 조각이 되어, 부하가 있을 때 하이드레이션 불일치가 났다. (순위 목록은 Suspense로 일부러 스트리밍한다) */}
      {front.member && (await NoticeBanner())}
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4">
        {front.member && (await TransferBanner({ context: front.member }))}
        {front.member?.role === "owner" && (await SetupChecklist({ storeId: front.member.store.id, slug: front.member.store.slug }))}
        {front.member && (await OrderSummary({ member: front.member, base: front.base }))}
        <SearchForm base={front.base} member={!!front.member} />
        <section aria-labelledby="ranking-title" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="ranking-title" className="text-lg font-bold">베스트셀러</h2>
            <RankingTabs base={front.base} active={kind} viewParam={viewParam} />
          </div>
          {kind === "library" && <LoanFilterForm action={front.base} filter={loan} />}
          {kind !== null && (
            <div className="flex justify-end">
              <ViewToggle view={view} hrefs={{ list: viewHref("list"), card: viewHref("card") }} />
            </div>
          )}
          {kind === null ? (
            <p className="text-sm text-muted-foreground">위 탭을 누르면 베스트셀러를 불러와요.</p>
          ) : (
            <Suspense key={`${kind}-${category}-${loanFilterKey(loan)}`} fallback={<RankingSkeleton />}>
              <RankingList front={front} kind={kind} category={String(category)} loan={loan} view={view} />
            </Suspense>
          )}
        </section>
      </main>
    </>
  );
}
