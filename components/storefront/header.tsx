import { Menu } from "lucide-react";
import Link from "next/link";
import { textLinkClass } from "@/components/auth-card";
import { LogoutButton } from "@/components/logout-button";
import { StoreMark } from "@/components/store-mark";
import type { Storefront } from "@/lib/store/storefront";

export function StoreHeader({ base, store, member }: Storefront) {
  // 방문자에게는 백오피스 메뉴를 아예 그리지 않는다
  const links =
    member &&
    [
      ["홈", ""], ["대시보드", "/dashboard"], ["주문", "/orders"], ["도서", "/books"], ["고객", "/customers"],
      ["판매", "/sales"], ["콘텐츠", "/contents"], ["설정", member.role === "owner" ? "/settings/store" : "/settings/account"],
    ].map(([label, path]) => (
      <Link key={label} href={`${base}${path}`} className="inline-flex min-h-11 min-w-11 items-center px-2 text-sm">
        {label}
      </Link>
    ));

  return (
    <header className="border-b">
      <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <StoreMark logoUrl={store.logo_url} className="size-8" />
          <h1 className="text-lg font-bold break-keep">
            <Link href={base} className="inline-flex min-h-11 items-center">{store.name}</Link>
          </h1>
          {/* "이 책 있나요?"를 물을 수 있게 연락처를 보여 준다 (UF-01) */}
          {!member && store.phone && (
            <a href={`tel:${store.phone}`} className="inline-flex min-h-11 items-center text-sm whitespace-nowrap text-muted-foreground">
              {store.phone}
            </a>
          )}
        </div>
        {links ? (
          <>
            <nav aria-label="서점 메뉴" className="hidden flex-wrap items-center gap-x-1 md:flex">
              {links}
              <LogoutButton />
            </nav>
            <details className="relative md:hidden">
              <summary aria-label="메뉴" className="flex size-11 cursor-pointer list-none items-center justify-center">
                <Menu aria-hidden className="size-6" />
              </summary>
              <nav aria-label="서점 메뉴" className="absolute right-0 z-40 flex w-44 flex-col rounded-lg border bg-popover p-1 shadow-lg">
                {links}
                <LogoutButton />
              </nav>
            </details>
          </>
        ) : (
          <Link href={`/login?next=${encodeURIComponent(base)}`} className={textLinkClass}>직원 로그인</Link>
        )}
      </div>
    </header>
  );
}
