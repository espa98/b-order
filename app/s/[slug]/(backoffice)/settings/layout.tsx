import Link from "next/link";
import { requireStoreContext } from "@/lib/store/context";

export default async function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { store, role } = await requireStoreContext((await params).slug);
  const ownerMenu = [
    ["매장 정보", "store"], ["직원", "members"], ["감사 이력", "audit"],
    ["요금제·결제", "billing"], ["내보내기·해지", "export"], ["지원 접근", "support"],
  ];
  const menu = [...(role === "owner" ? ownerMenu : []), ["내 계정", "account"]];

  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="설정 메뉴" className="flex flex-wrap gap-1 border-b">
        {menu.map(([label, path]) => (
          <Link key={path} href={`/s/${store.slug}/settings/${path}`} className="inline-flex min-h-11 items-center px-3 text-sm">
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
