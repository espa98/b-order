"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { textLinkClass } from "@/components/auth-card";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { useActionForm } from "@/components/use-action-form";
import { loginSchema } from "@/lib/auth/schemas";
import { login, resendConfirmation } from "./actions";

export function LoginForm({ next }: { next: string | null }) {
  const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });
  const { result, pending, run } = useActionForm();
  const resend = useActionForm();

  return (
    <>
      {/* method="post": 스크립트가 늦게 떠도 비밀번호가 주소에 실리지 않는다 */}
      <form method="post" noValidate className="flex flex-col gap-3" onSubmit={handleSubmit((v) => run(() => login(v, next)))}>
        <FormField label="이메일" type="email" autoComplete="email" error={errors.email?.message ?? result.fieldErrors?.email} {...register("email")} />
        <FormField label="비밀번호" type="password" autoComplete="current-password" error={errors.password?.message ?? result.fieldErrors?.password} {...register("password")} />
        <FormMessage error={result.error} />
        <Button type="submit" className="min-h-11" disabled={pending}>로그인</Button>
      </form>
      {result.unconfirmedEmail && (
        <>
          <Button variant="outline" className="min-h-11" disabled={resend.pending} onClick={() => resend.run(() => resendConfirmation(result.unconfirmedEmail!, next))}>
            인증 메일 다시 보내기
          </Button>
          <FormMessage {...resend.result} />
        </>
      )}
      <Link href="/reset-password" className={textLinkClass}>비밀번호 재설정</Link>
      <Link href="/signup" className={textLinkClass}>서점 가입</Link>
    </>
  );
}
