"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { useActionForm } from "@/components/use-action-form";
import { signupSchema } from "@/lib/auth/schemas";
import { acceptInvitation, signUpForInvitation } from "./actions";

export function AcceptButton({ token }: { token: string }) {
  const { result, pending, run } = useActionForm();
  return (
    <>
      <FormMessage {...result} />
      <Button className="min-h-11" disabled={pending} onClick={() => run(() => acceptInvitation(token))}>
        초대 수락
      </Button>
    </>
  );
}

export function SignupForm({ token, email }: { token: string; email: string }) {
  const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof signupSchema>>({
    resolver: zodResolver(signupSchema),
    defaultValues: { agree: false },
  });
  const { result, pending, run } = useActionForm();
  return (
    <form method="post" noValidate className="flex flex-col gap-3" onSubmit={handleSubmit((v) => run(() => signUpForInvitation(token, v)))}>
      <FormField label="이메일" name="email" type="email" value={email} readOnly autoComplete="username" />
      <FormField label="이름" autoComplete="name" error={errors.name?.message} {...register("name")} />
      <FormField label="비밀번호" type="password" autoComplete="new-password" error={errors.password?.message} {...register("password")} />
      <FormField label="비밀번호 확인" type="password" autoComplete="new-password" error={errors.passwordConfirm?.message} {...register("passwordConfirm")} />
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" className="size-5" {...register("agree")} />
        이용약관과 개인정보 처리에 동의합니다
      </label>
      {errors.agree && <p role="alert" className="text-sm text-destructive">{errors.agree.message}</p>}
      <FormMessage {...result} />
      <Button type="submit" className="min-h-11" disabled={pending}>가입하기</Button>
    </form>
  );
}
