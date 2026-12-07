"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  ["서점", "/admin/stores"], ["사용량", "/admin/usage"], ["구독·청구", "/admin/billing"], ["공지", "/admin/notices"],
  ["설정", "/admin/settings"], ["감사·오류", "/admin/audit"],
] as const;

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="콘솔 메뉴" className="flex shrink-0 flex-wrap gap-1 border-b border-sidebar-border bg-sidebar p-2 text-sidebar-foreground md:w-44 md:flex-col md:flex-nowrap md:border-r md:border-b-0">
      {ITEMS.map(([label, href]) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn("flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-sm md:justify-start", active ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground" : "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground")}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
