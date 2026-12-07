import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/nav";
import { LogoutButton } from "@/components/logout-button";
import { requireAdmin } from "@/lib/admin/guard";

export const metadata: Metadata = { title: "슈퍼유저 콘솔 | B-ORDER" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { email } = await requireAdmin();
  return (
    <div className="flex min-h-dvh flex-col">
      {/* 서점 화면과 헷갈리지 않게 다른 색의 띠 (화면구조 3.3) */}
      <header className="flex flex-wrap items-center justify-between gap-2 bg-purple-700 px-4 py-2 text-white">
        <p className="text-sm font-bold">슈퍼유저</p>
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm">{email}</span>
          <div className="text-foreground"><LogoutButton /></div>
        </div>
      </header>
      <div className="flex flex-1 flex-col md:flex-row">
        <AdminNav />
        <main className="min-w-0 flex-1 p-4 md:p-7">{children}</main>
      </div>
    </div>
  );
}
