// L-03 AI 검색 결과
import { ClosedStore } from "@/components/storefront/closed-store";
import { AiSearch } from "@/components/storefront/ai-search";
import { StoreHeader } from "@/components/storefront/header";
import { currentView } from "@/components/storefront/view-mode-server";
import { loadStorefront } from "@/lib/store/storefront";

export const metadata = { robots: { index: false } };

export default async function AiSearchPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const front = await loadStorefront((await params).slug);
  if (!front.store.is_open) return <ClosedStore {...front} />;
  const { q } = await searchParams;
  const question = (Array.isArray(q) ? q[0] : (q ?? "")).trim().slice(0, 300);

  return (
    <>
      <StoreHeader {...front} />
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-3 p-4">
        <h2 className="text-lg font-bold">AI로 찾기</h2>
        <AiSearch
          slug={front.slug}
          base={front.base}
          initialQuestion={question}
          initialView={await currentView(undefined)}
          siteKey={front.member ? undefined : process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || undefined}
        />
      </main>
    </>
  );
}
