import type { Metadata } from "next";
import { AuthCard } from "@/components/auth-card";
import { FormMessage } from "@/components/form-field";
import { safeNext } from "@/lib/auth/safe-next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "로그인 | B-ORDER" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string; confirm?: string }>;
}) {
  const { next, reset, confirm } = await searchParams;
  return (
    <AuthCard title="로그인">
      {reset && <FormMessage message="비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요." />}
      {confirm === "failed" && <FormMessage error="인증 링크가 만료됐거나 이미 사용됐어요." />}
      <LoginForm next={safeNext(next)} />
    </AuthCard>
  );
}
