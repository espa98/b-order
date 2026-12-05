import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { LogoutButton } from "@/components/logout-button";
import { Button } from "@/components/ui/button";
import { destinationAfterLogin } from "@/lib/auth/destination";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "소속 서점 없음 | B-ORDER" };

export default async function NoStorePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const destination = await destinationAfterLogin(supabase);
  if (destination !== "/no-store") redirect(destination);

  return (
    <AuthCard title="아직 소속된 서점이 없어요.">
      <p className="text-sm break-keep">서점 대표가 보낸 초대 메일을 확인해 주세요. 초대받은 이메일: {user.email}</p>
      <Button asChild className="min-h-11"><Link href="/signup">새 서점 만들기</Link></Button>
      <LogoutButton />
    </AuthCard>
  );
}
