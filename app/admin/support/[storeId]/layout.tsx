// A-09 고정 띠와 메뉴. 읽기 전용: 이 아래 화면에는 쓰기 버튼이 없다.
import Link from "next/link";
import { z } from "zod";
import { Remaining } from "@/components/support/remaining";
import { requireAdmin } from "@/lib/admin/guard";
import { createClient } from "@/lib/supabase/server";

const TABS = [
  ["개요", ""], ["주문", "/orders"], ["도서", "/books"], ["고객", "/customers"],
  ["입고·반품", "/receipts"], ["콘텐츠", "/contents"], ["판매", "/sales"],
] as const;

export default async function SupportLayout({ children, params }: {
  children: React.ReactNode;
  params: Promise<{ storeId: string }>;
}) {
  await requireAdmin();
  const { storeId } = await params;
  const supabase = await createClient();
  const store = z.uuid().safeParse(storeId).success
    ? (await supabase.from("stores").select("name, support_access_until").eq("id", storeId).maybeSingle()).data
    : null;
  const until = store?.support_access_until;
  if (!store || !until || new Date(until) <= new Date()) return <>{children}</>;

  return (
    <div className="flex flex-col gap-3">
      <div role="region" aria-label="지원 접근" className="sticky top-0 z-30 rounded-lg bg-amber-300 px-3 py-2 text-sm font-semibold text-amber-950">
        읽기 전용 · {store.name} · 남은 시간 <Remaining until={until} />
      </div>
      <nav aria-label="열람 메뉴" className="flex flex-wrap gap-1 border-b">
        {TABS.map(([label, path]) => (
          <Link key={label} href={`/admin/support/${storeId}${path}`} prefetch={false} className="inline-flex min-h-11 min-w-11 items-center px-3 text-sm">
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
