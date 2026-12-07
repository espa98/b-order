// P-04 서점 가입: 계정 → 서점 정보 → 확인 (F-JOIN-01, UF-04)
import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, textLinkClass } from "@/components/auth-card";
import { LogoutButton } from "@/components/logout-button";
import { Button } from "@/components/ui/button";
import { seoulToday } from "@/components/inventory/ui";
import { getMyMembership } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";
import { AccountForm, StoreForm } from "./forms";

export const metadata: Metadata = { title: "서점 가입 | B-ORDER" };

const Step = ({ now }: { now: 1 | 2 }) => (
  <ol aria-label="가입 단계" className="flex gap-3 text-sm">
    {["계정", "서점 정보", "확인"].map((label, i) => (
      <li key={label} aria-current={i + 1 === now ? "step" : undefined} className={i + 1 === now ? "font-bold" : "text-muted-foreground"}>
        {i + 1}. {label}
      </li>
    ))}
  </ol>
);

export default async function SignupPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return (
      <AuthCard title="서점 가입">
        <Step now={1} />
        <AccountForm />
        <Link href="/login" className={textLinkClass}>이미 계정이 있어요</Link>
      </AuthCard>
    );
  }

  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  // 슈퍼유저 세션이 남아 있으면 콘솔로 조용히 보내지 않고, 이유와 선택지를 보여 준다
  if (isAdmin) {
    return (
      <AuthCard title="슈퍼유저 계정으로 로그인되어 있어요. 서점 가입은 다른 이메일로 해 주세요.">
        <Button asChild className="min-h-11"><Link href="/admin/stores">슈퍼유저 콘솔로</Link></Button>
        <LogoutButton next="/signup" label="로그아웃하고 서점 가입" />
      </AuthCard>
    );
  }

  const membership = await getMyMembership();
  if (membership) {
    return (
      <AuthCard title={`이 계정은 이미 ${membership.name} 소속이에요. 다른 이메일로 가입해 주세요.`}>
        <Button asChild className="min-h-11"><Link href={`/s/${membership.slug}`}>내 서점으로</Link></Button>
        <LogoutButton next="/signup" label="로그아웃하고 다른 이메일로 가입" />
      </AuthCard>
    );
  }

  return (
    <AuthCard title="서점 가입">
      <StoreForm today={seoulToday().slice(2).replaceAll("-", "")} />
      <p className="text-sm text-muted-foreground">로그인: {user.email}</p>
      <LogoutButton />
    </AuthCard>
  );
}
