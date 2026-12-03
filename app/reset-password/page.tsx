import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, textLinkClass } from "@/components/auth-card";
import { NewPasswordForm, RequestForm } from "./forms";

export const metadata: Metadata = { title: "비밀번호 재설정 | B-ORDER", referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token_hash?: string }> }) {
  const { token_hash: tokenHash } = await searchParams;
  return (
    <AuthCard title="비밀번호 재설정">
      {tokenHash ? <NewPasswordForm tokenHash={tokenHash} /> : <RequestForm />}
      {tokenHash && <Link href="/reset-password" className={textLinkClass}>재설정 메일 다시 요청</Link>}
      <Link href="/login" className={textLinkClass}>로그인으로</Link>
    </AuthCard>
  );
}
