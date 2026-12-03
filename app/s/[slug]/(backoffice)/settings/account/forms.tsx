"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { FormField } from "@/components/form-field";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { useActionForm } from "@/components/use-action-form";
import { changePasswordSchema, profileSchema, type FormResult } from "@/lib/auth/schemas";
import { changePassword, updateProfile } from "./actions";

function useToastResult() {
  const toast = useToast();
  return (r: FormResult) => {
    if (r.message) toast("success", r.message);
    if (r.error) toast("error", r.error);
  };
}

export function ProfileForm({ name, phone }: { name: string; phone: string }) {
  const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name, phone },
  });
  const { result, pending, run } = useActionForm();
  const notify = useToastResult();
  return (
    <form method="post" noValidate className="flex flex-col gap-3" onSubmit={handleSubmit((v) => run(() => updateProfile(v), notify))}>
      <FormField label="이름" autoComplete="name" error={errors.name?.message ?? result.fieldErrors?.name} {...register("name")} />
      <FormField label="연락처" type="tel" autoComplete="tel" error={errors.phone?.message ?? result.fieldErrors?.phone} {...register("phone")} />
      <Button type="submit" className="min-h-11" disabled={pending}>저장</Button>
    </form>
  );
}

export function PasswordForm() {
  const { register, handleSubmit, reset, formState: { errors } } = useForm<z.infer<typeof changePasswordSchema>>({
    resolver: zodResolver(changePasswordSchema),
  });
  const { result, pending, run } = useActionForm();
  const notify = useToastResult();
  const done = (r: FormResult) => {
    notify(r);
    if (r.message) reset();
  };
  return (
    <form method="post" noValidate className="flex flex-col gap-3" onSubmit={handleSubmit((v) => run(() => changePassword(v), done))}>
      <FormField label="현재 비밀번호" type="password" autoComplete="current-password" error={errors.currentPassword?.message ?? result.fieldErrors?.currentPassword} {...register("currentPassword")} />
      <FormField label="새 비밀번호" type="password" autoComplete="new-password" error={errors.password?.message ?? result.fieldErrors?.password} {...register("password")} />
      <FormField label="새 비밀번호 확인" type="password" autoComplete="new-password" error={errors.passwordConfirm?.message} {...register("passwordConfirm")} />
      <Button type="submit" className="min-h-11" disabled={pending}>비밀번호 변경</Button>
    </form>
  );
}
