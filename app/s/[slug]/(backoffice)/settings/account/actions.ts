"use server";

import { revalidatePath } from "next/cache";
import { changePasswordSchema, fieldErrors, profileSchema, type FormResult } from "@/lib/auth/schemas";
import { createClient } from "@/lib/supabase/server";

const failed = { error: "저장하지 못했어요. 잠시 후 다시 시도해 주세요." };

export async function updateProfile(values: unknown): Promise<FormResult> {
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return fieldErrors(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_my_profile", {
    p_display_name: parsed.data.name,
    p_phone: parsed.data.phone,
  });
  if (error) return failed;
  revalidatePath("/s/[slug]", "layout");
  return { message: "내 정보를 저장했어요." };
}

export async function changePassword(values: unknown): Promise<FormResult> {
  const parsed = changePasswordSchema.safeParse(values);
  if (!parsed.success) return fieldErrors(parsed.error);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return { error: "로그인이 필요합니다." };

  // 열린 화면을 남이 써서 비밀번호를 바꾸지 못하게 현재 비밀번호를 확인한다
  const check = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.currentPassword });
  if (check.error) return { fieldErrors: { currentPassword: "현재 비밀번호가 올바르지 않아요." } };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return error.code === "same_password" ? { fieldErrors: { password: "이전과 다른 비밀번호여야 해요." } } : failed;
  }
  return { message: "비밀번호를 바꿨어요." };
}
