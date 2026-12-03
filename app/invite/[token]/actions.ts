"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { fieldErrors, signupSchema, type FormResult } from "@/lib/auth/schemas";
import { createClient } from "@/lib/supabase/server";
import { findInvitation } from "./lookup";

const acceptErrors: Record<string, string> = {
  AUTH_REQUIRED: "로그인이 필요합니다.",
  INVITE_NOT_FOUND: "초대를 찾을 수 없어요. 대표에게 다시 요청해 주세요.",
  INVITE_USED: "이미 사용된 초대예요.",
  INVITE_EXPIRED: "초대가 만료됐어요. 대표에게 다시 요청해 주세요.",
  INVITE_EMAIL_MISMATCH: "초대받은 이메일로 로그인해 주세요.",
  INVITE_OTHER_STORE: "이미 다른 서점 소속이라 수락할 수 없어요.",
  INVITE_STORE_UNAVAILABLE: "지금은 이 서점에 합류할 수 없어요. 대표에게 문의해 주세요.",
};

export async function acceptInvitation(token: string): Promise<FormResult> {
  const supabase = await createClient();
  const { data: slug, error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error) return { error: acceptErrors[error.message] ?? "수락하지 못했어요. 잠시 후 다시 시도해 주세요." };
  redirect(`/s/${slug}`);
}

export async function signUpForInvitation(token: string, values: unknown): Promise<FormResult> {
  const parsed = signupSchema.safeParse(values);
  if (!parsed.success) return fieldErrors(parsed.error);

  // 이메일은 화면 값이 아니라 초대에 적힌 값을 쓴다
  const invitation = await findInvitation(token);
  if (invitation.state !== "pending") return { error: "사용할 수 없는 초대예요. 화면을 새로 고쳐 주세요." };

  const origin = (await headers()).get("origin");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: invitation.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.name },
      emailRedirectTo: origin ? `${origin}/invite/${encodeURIComponent(token)}` : undefined,
    },
  });
  const exists = error?.code === "user_already_exists" || data.user?.identities?.length === 0;
  if (exists) return { error: "이미 가입된 이메일입니다. 로그인해 주세요." };
  if (error) return { error: "가입하지 못했어요. 잠시 후 다시 시도해 주세요." };
  if (data.session) redirect(`/invite/${encodeURIComponent(token)}`);
  return { message: "인증 메일을 보냈어요. 메일의 링크를 누른 뒤 초대를 수락해 주세요." };
}
