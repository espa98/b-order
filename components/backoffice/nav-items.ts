import type { Database } from "@/lib/supabase/database.types";

export type NavIcon =
  | "home" | "dashboard" | "orders" | "books" | "purchases" | "receipts" | "suppliers" | "returns"
  | "customers" | "contents" | "sales" | "settings";
/** sub: 화면구조 3.2의 "도서" 아래 하위 메뉴 */
export type NavItem = { label: string; href: string; icon: NavIcon; sub?: boolean };

/** 서버에서 만든다. 직원에게는 대표 전용 항목을 아예 넣지 않는다. */
export function navItems(slug: string, role: Database["public"]["Enums"]["member_role"]): NavItem[] {
  const base = `/s/${slug}`;
  const owner = role === "owner";
  return [
    { label: "홈", href: base, icon: "home" },
    { label: "대시보드", href: `${base}/dashboard`, icon: "dashboard" },
    { label: "주문", href: `${base}/orders`, icon: "orders" },
    { label: "도서", href: `${base}/books`, icon: "books" },
    { label: "발주", href: `${base}/purchase-orders`, icon: "purchases", sub: true },
    { label: "입고", href: `${base}/receipts`, icon: "receipts", sub: true },
    { label: "매입처", href: `${base}/suppliers`, icon: "suppliers", sub: true },
    ...(owner ? [{ label: "매입처 반품 (대표)", href: `${base}/supplier-returns`, icon: "returns", sub: true } as const] : []),
    { label: "고객", href: `${base}/customers`, icon: "customers" },
    { label: "콘텐츠", href: `${base}/contents`, icon: "contents" },
    { label: "판매", href: `${base}/sales`, icon: "sales" },
    { label: "설정", href: `${base}/settings/${owner ? "store" : "account"}`, icon: "settings" },
  ];
}
