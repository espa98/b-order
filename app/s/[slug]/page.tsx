import Link from "next/link";
import { notFound } from "next/navigation";
import { textLinkClass } from "@/components/auth-card";
import { LogoutButton } from "@/components/logout-button";
import { getMyMembership } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

// 랜딩의 검색·순위는 4단계. 여기서는 서점 이름과 진입 메뉴만 둔다.
export default async function StoreLandingPage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug.toLowerCase();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("public_store_profile", { p_slug: slug });
  if (error) throw new Error(`서점 조회 실패: ${error.message}`);
  const store = data?.[0];
  if (!store) notFound();

  const membership = await getMyMembership();
  const mine = membership?.slug === slug ? membership : null;
  const base = `/s/${slug}`;

  if (!store.is_open) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-4 text-center">
        <h1 className="text-xl font-bold">{store.name}</h1>
        <p>{mine?.status === "suspended" ? "이용이 정지된 서점입니다." : "지금은 이용할 수 없는 서점이에요."}</p>
        {mine && <LogoutButton />}
      </main>
    );
  }

  // 방문자에게는 백오피스 메뉴를 아예 그리지 않는다
  const menu = mine && [
    ["대시보드", "dashboard"], ["주문", "orders"], ["도서", "books"], ["고객", "customers"],
    ["판매", "sales"], ["콘텐츠", "contents"], ["설정", mine.role === "owner" ? "settings/store" : "settings/account"],
  ];

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
        <h1 className="text-lg font-bold">{store.name}</h1>
        {menu ? (
          <nav aria-label="서점 메뉴" className="flex flex-wrap items-center gap-x-1">
            {menu.map(([label, path]) => (
              <Link key={path} href={`${base}/${path}`} className="inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-sm">
                {label}
              </Link>
            ))}
            <LogoutButton />
          </nav>
        ) : (
          <Link href={`/login?next=${encodeURIComponent(base)}`} className={textLinkClass}>직원 로그인</Link>
        )}
      </header>
      <main className="p-4" />
    </>
  );
}
