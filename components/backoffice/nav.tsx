"use client";

import {
  BookOpen, ChartColumn, ChevronDown, ClipboardList, Ellipsis, House, LayoutDashboard, PackagePlus, PenLine,
  ReceiptText, Settings, Store, Truck, Undo2, Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { cn } from "@/lib/utils";
import type { NavIcon, NavItem } from "./nav-items";

const icons: Record<NavIcon, typeof House> = {
  home: House, dashboard: LayoutDashboard, orders: ReceiptText, books: BookOpen, purchases: ClipboardList, receipts: PackagePlus,
  suppliers: Truck, returns: Undo2, customers: Users, contents: PenLine, sales: ChartColumn, settings: Settings,
};

function useIsActive() {
  const pathname = usePathname();
  return (item: NavItem) => {
    if (item.icon === "home") return pathname === item.href;
    const section = item.icon === "settings" ? item.href.replace(/\/[^/]+$/, "") : item.href;
    return pathname === section || pathname.startsWith(`${section}/`);
  };
}

/** 서점 이름 옆 표시: 설정한 로고, 없으면 서점 아이콘 */
export function StoreMark({ logoUrl, className }: { logoUrl: string | null; className: string }) {
  return logoUrl
    // eslint-disable-next-line @next/next/no-img-element -- 서점이 올린 외부 주소
    ? <img src={logoUrl} alt="" className={cn("shrink-0 rounded object-cover", className)} />
    : <Store aria-hidden className={cn("shrink-0", className)} />;
}

/** 태블릿(768px~)은 아이콘만, 넓은 화면(1024px~)은 이름까지. 넓은 화면의 하위 메뉴는 아이콘을 둔 채 들여 쓴다 */
export function Sidebar({ storeName, logoUrl, items }: { storeName: string; logoUrl: string | null; items: NavItem[] }) {
  const isActive = useIsActive();
  return (
    <aside className="sticky top-0 hidden h-dvh w-16 shrink-0 flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex lg:w-58">
      <p className="flex items-center justify-center gap-2 px-3 pt-6 pb-4 font-heading text-lg font-bold lg:justify-start lg:px-5">
        <StoreMark logoUrl={logoUrl} className="size-8" />
        <span className="hidden min-w-0 truncate lg:block">{storeName}</span>
      </p>
      <nav aria-label="백오피스 메뉴" className="flex flex-col gap-1 px-3 py-2">
        {items.map((item) => {
          const Icon = icons[item.icon];
          return (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
              aria-current={isActive(item) ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-center gap-3 rounded-lg px-3 text-sm lg:justify-start",
                item.sub && "lg:pl-7",
                isActive(item) ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground" : "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              )}
            >
              <Icon aria-hidden className="size-5 shrink-0" />
              <span className="sr-only lg:not-sr-only">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}

/** 휴대폰 하단 탭: 홈·주문·도서·고객·더보기 */
export function BottomTabs({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const isActive = useIsActive();
  const primary: NavIcon[] = ["home", "orders", "books", "customers"];
  const tabs = items.filter((i) => primary.includes(i.icon));
  const more = items.filter((i) => !primary.includes(i.icon));
  const tabClass = "flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs";

  return (
    <nav aria-label="하단 메뉴" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-card md:hidden">
      {tabs.map((item) => {
        const Icon = icons[item.icon];
        return (
          <Link key={item.href} href={item.href} aria-current={isActive(item) ? "page" : undefined} className={cn(tabClass, isActive(item) && "font-semibold")}>
            <Icon aria-hidden className="size-5" />
            {item.label}
          </Link>
        );
      })}
      {/* key: 이동하면 닫힌다 */}
      <details key={pathname} className="relative">
        <summary className={cn(tabClass, "cursor-pointer list-none")}>
          <Ellipsis aria-hidden className="size-5" />
          더보기
        </summary>
        <ul className="absolute right-1 bottom-full mb-1 max-h-[70dvh] w-44 overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg">
          {more.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="flex min-h-11 items-center px-3 text-sm">{item.label}</Link>
            </li>
          ))}
        </ul>
      </details>
    </nav>
  );
}

export function UserMenu({ name, roleLabel, accountHref }: { name: string; roleLabel: string; accountHref: string }) {
  const pathname = usePathname();
  return (
    <details key={pathname} className="relative">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm whitespace-nowrap">
        <span className="max-w-24 truncate">{name}</span>({roleLabel})
        <ChevronDown aria-hidden className="size-4" />
      </summary>
      <div className="absolute right-0 z-40 flex w-40 flex-col gap-1 rounded-lg border bg-popover p-1 shadow-lg">
        <Link href={accountHref} className="flex min-h-11 items-center px-3 text-sm">내 계정</Link>
        <LogoutButton />
      </div>
    </details>
  );
}
