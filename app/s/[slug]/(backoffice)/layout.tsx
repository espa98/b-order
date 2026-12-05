import { Plus } from "lucide-react";
import Link from "next/link";
import { BottomTabs, Sidebar, UserMenu } from "@/components/backoffice/nav";
import { navItems } from "@/components/backoffice/nav-items";
import { QuickSearch } from "@/components/backoffice/quick-search";
import { NoticeBanner } from "@/components/notice-banner";
import { UsageBanner } from "@/components/usage-banner";
import { Button } from "@/components/ui/button";
import { requireStoreContext } from "@/lib/store/context";

export default async function BackofficeLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { store, role, status, writable, userName } = await requireStoreContext((await params).slug);
  const base = `/s/${store.slug}`;
  const items = navItems(store.slug, role);

  return (
    <div className="flex min-h-dvh">
      <Sidebar storeName={store.name} items={items} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-2 border-b px-4 py-2">
          <p className="w-full truncate text-sm font-bold md:w-auto lg:hidden">{store.name}</p>
          <QuickSearch slug={store.slug} className="relative order-last w-full md:order-none md:w-auto md:flex-1" />
          <div className="ml-auto flex items-center gap-2">
            {writable && (
              <Button asChild className="min-h-11">
                <Link href={`${base}/orders/new`}><Plus aria-hidden />주문 등록</Link>
              </Button>
            )}
            <UserMenu name={userName} roleLabel={role === "owner" ? "대표" : "직원"} accountHref={`${base}/settings/account`} />
          </div>
        </header>

        <NoticeBanner />
        {role === "owner" && <UsageBanner storeId={store.id} slug={store.slug} />}
        {status === "past_due" && (
          <p role="status" className="bg-orange-100 px-4 py-2 text-sm text-orange-900">결제에 실패했어요. 유예 기간 동안은 그대로 쓸 수 있어요.</p>
        )}
        {status === "read_only" && (
          <p role="status" className="bg-red-100 px-4 py-2 text-sm text-red-900">읽기 전용 상태예요. 수령가능 주문의 완료만 할 수 있어요.</p>
        )}

        <main className="flex-1 p-4 pb-20 md:pb-4">{children}</main>
      </div>
      <BottomTabs items={items} />
    </div>
  );
}
