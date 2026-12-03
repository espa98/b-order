"use server";

import { redirect } from "next/navigation";
import { fieldErrors, newPasswordSchema, resetRequestSchema, type FormResult } from "@/lib/auth/schemas";
import { createClient } from "@/lib/supabase/server";

// 메일은 Supabase Auth가 보낸다(SMTP를 Resend로 설정). 링크 유효 시간 1시간은 Auth 설정(otp_expiry).
export async function requestReset(values: unknown): Promise<FormResult> {
  const parsed = resetRequestSchema.safeParse(values);
  if (!parsed.success) return fieldErrors(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email);
  // 가입 여부가 드러나지 않게 항상 같은 안내 (F-AUTH-03)
  if (error) console.error("비밀번호 재설정 메일 요청 실패:", error.code ?? error.status);
  return { message: "메일을 보냈어요. 메일함을 확인해 주세요." };
}

export async function setNewPassword(tokenHash: string, values: unknown): Promise<FormResult> {
  const parsed = newPasswordSchema.safeParse(values);
  if (!parsed.success) return fieldErrors(parsed.error);

  const supabase = await createClient();
  // 링크를 열 때가 아니라 저장할 때 토큰을 쓴다(메일 검사기가 먼저 열어도 안전)
  const verified = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
  if (verified.error) return { error: "링크가 만료됐거나 이미 사용됐어요. 재설정 메일을 다시 요청해 주세요." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  await supabase.auth.signOut();
  if (error) {
    return {
      error: error.code === "same_password"
        ? "이전과 다른 비밀번호여야 해요. 재설정 메일을 다시 요청해 주세요."
        : "비밀번호를 저장하지 못했어요. 재설정 메일을 다시 요청해 주세요.",
    };
  }
  redirect("/login?reset=1");
}
