import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, textLinkClass } from "@/components/auth-card";
import { LogoutButton } from "@/components/logout-button";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { getMyMembership } from "@/lib/store/context";
import { AcceptButton, SignupForm } from "./forms";
import { findInvitation } from "./lookup";

export const metadata: Metadata = { title: "초대 수락 | B-ORDER", referrer: "no-referrer" };

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const { token } = await params;
  const { mode } = await searchParams;
  const invitation = await findInvitation(token);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const path = `/invite/${encodeURIComponent(token)}`;
  const loginHref = `/login?next=${encodeURIComponent(path)}`;

  if (invitation.state !== "pending") {
    const title = {
      not_found: "초대를 찾을 수 없어요. 대표에게 다시 요청해 주세요.",
      expired: "초대가 만료됐어요. 대표에게 다시 요청해 주세요.",
      used: "이미 사용된 초대예요. 로그인해 주세요.",
    }[invitation.state];
    return (
      <AuthCard title={title}>
        <Link href="/login" className={textLinkClass}>로그인으로</Link>
      </AuthCard>
    );
  }

  const title = `${invitation.storeName}에서 ${invitation.role === "owner" ? "대표로" : "직원으로"} 초대했어요`;
  const email = <p className="text-sm">초대 이메일: {invitation.email}</p>;

  if (!user) {
    return (
      <AuthCard title={title}>
        {mode === "signup" ? (
          <SignupForm token={token} email={invitation.email} />
        ) : (
          <>
            {email}
            <Button asChild className="min-h-11"><Link href={loginHref}>로그인하고 수락</Link></Button>
            <Button asChild variant="outline" className="min-h-11"><Link href={`${path}?mode=signup`}>가입하고 수락</Link></Button>
          </>
        )}
      </AuthCard>
    );
  }

  if (user.email?.toLowerCase() !== invitation.email.toLowerCase()) {
    return (
      <AuthCard title="초대받은 이메일로 로그인해 주세요.">
        {email}
        <p className="text-sm">지금 로그인: {user.email}</p>
        <LogoutButton next={loginHref} label="로그아웃하고 다시 로그인" />
      </AuthCard>
    );
  }

  const membership = await getMyMembership();
  if (membership) {
    return (
      <AuthCard title={`이미 ${membership.name} 소속이라 수락할 수 없어요.`}>
        <p className="text-sm">한 계정은 한 서점만 쓸 수 있어요.</p>
        <Button asChild className="min-h-11"><Link href={`/s/${membership.slug}`}>내 서점으로</Link></Button>
        <LogoutButton />
      </AuthCard>
    );
  }

  return (
    <AuthCard title={title}>
      {email}
      <AcceptButton token={token} />
    </AuthCard>
  );
}
