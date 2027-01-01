import { Plus } from "lucide-react";
import Link from "next/link";
import { BottomTabs, Sidebar, UserMenu } from "@/components/backoffice/nav";
import { navItems } from "@/components/backoffice/nav-items";
import { QuickSearch } from "@/components/backoffice/quick-search";
import { NoticeBanner } from "@/components/notice-banner";
import { StoreMark } from "@/components/store-mark";
import { UsageBanner } from "@/components/usage-banner";
import { Button } from "@/components/ui/button";
import { pastDueText } from "@/lib/billing/state";
import { requireStoreContext } from "@/lib/store/context";
import { logoPublicUrl } from "@/lib/store/logo";
import { createClient } from "@/lib/supabase/server";

export default async function BackofficeLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { store, role, status, writable, userName } = await requireStoreContext((await params).slug);
  const base = `/s/${store.slug}`;
  const supabase = await createClient();
  const [{ data: billingState }, { data: storeRow }] = await Promise.all([
    supabase.rpc("store_billing_state", { p_store: store.id }),
    // 로고를 못 읽어도 화면은 그대로 쓴다(기본 아이콘)
    supabase.from("stores").select("logo_url").eq("id", store.id).maybeSingle(),
  ]);
  const logoUrl = logoPublicUrl(storeRow?.logo_url ?? null);
  const billing = billingState as { grace_until: string | null; canceled_at: string | null } | null;
  const items = navItems(store.slug, role);

  return (
    <div className="flex min-h-dvh">
      <Sidebar storeName={store.name} logoUrl={logoUrl} items={items} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-2 border-b bg-card px-4 py-2 md:px-7 md:py-2.5">
          <p className="flex w-full min-w-0 items-center gap-1.5 text-sm font-bold md:w-auto lg:hidden">
            <StoreMark logoUrl={logoUrl} className="size-6" />
            <span className="truncate">{store.name}</span>
          </p>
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

        {/* async 서버 컴포넌트는 <X />가 아니라 await로 부른다. 자식으로 두면 나중에 도착하는 조각이 되어, 부하가 있을 때 하이드레이션 불일치가 났다. */}
        {await NoticeBanner()}
        {role === "owner" && (await UsageBanner({ storeId: store.id, slug: store.slug }))}
        {status === "past_due" && (
          <p role="status" className="bg-warn px-4 py-2 text-sm text-warn-foreground">
            {pastDueText(billing?.grace_until ?? null)}
            {role === "owner" ? (
              <> <Link href={`${base}/settings/billing`} className="font-semibold underline">결제 수단 변경</Link></>
            ) : " 대표에게 알려 주세요."}
          </p>
        )}
        {billing?.canceled_at && (
          <p role="status" className="bg-muted px-4 py-2 text-sm">해지가 예약돼 있어요.{role === "owner" && <> <Link href={`${base}/settings/export`} className="font-semibold underline">내보내기·해지</Link></>}</p>
        )}
        {status === "read_only" && (
          <p role="status" className="bg-danger px-4 py-2 text-sm text-danger-foreground">읽기 전용 상태예요. 수령가능 주문의 완료만 할 수 있어요.{role === "owner" && <> <Link href={`${base}/settings/billing`} className="font-semibold underline">결제하기</Link></>}</p>
        )}

        <main className="flex-1 p-4 pb-20 md:p-7">{children}</main>
      </div>
      <BottomTabs items={items} />
    </div>
  );
}
