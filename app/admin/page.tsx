import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "슈퍼유저 콘솔 | B-ORDER" };

export default async function AdminPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (!isAdmin) redirect("/");

  return (
    <>
      <p className="bg-purple-700 px-4 py-2 text-sm font-semibold text-white">슈퍼유저</p>
      <main className="flex flex-col items-start gap-4 p-4">
        <h1 className="text-xl font-bold">서점 목록</h1>
        <LogoutButton />
      </main>
    </>
  );
}
