"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { useActionForm } from "@/components/use-action-form";
import { newPasswordSchema, resetRequestSchema } from "@/lib/auth/schemas";
import { requestReset, setNewPassword } from "./actions";

export function RequestForm() {
  const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof resetRequestSchema>>({
    resolver: zodResolver(resetRequestSchema),
  });
  const { result, pending, run } = useActionForm();
  return (
    <form method="post" noValidate className="flex flex-col gap-3" onSubmit={handleSubmit((v) => run(() => requestReset(v)))}>
      <FormField label="이메일" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      <FormMessage {...result} />
      <Button type="submit" className="min-h-11" disabled={pending}>재설정 메일 받기</Button>
    </form>
  );
}

export function NewPasswordForm({ tokenHash }: { tokenHash: string }) {
  const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof newPasswordSchema>>({
    resolver: zodResolver(newPasswordSchema),
  });
  const { result, pending, run } = useActionForm();
  return (
    <form method="post" noValidate className="flex flex-col gap-3" onSubmit={handleSubmit((v) => run(() => setNewPassword(tokenHash, v)))}>
      <FormField label="새 비밀번호" type="password" autoComplete="new-password" error={errors.password?.message} {...register("password")} />
      <FormField label="새 비밀번호 확인" type="password" autoComplete="new-password" error={errors.passwordConfirm?.message} {...register("passwordConfirm")} />
      <FormMessage {...result} />
      <Button type="submit" className="min-h-11" disabled={pending}>비밀번호 저장</Button>
    </form>
  );
}
