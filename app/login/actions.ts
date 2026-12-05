"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { destinationAfterLogin } from "@/lib/auth/destination";
import {
  addFailure, LOCK_COOKIE, lockMessage, parseFailures, remainingLockSeconds, serializeFailures,
} from "@/lib/auth/lockout";
import { safeNext } from "@/lib/auth/safe-next";
import { fieldErrors, loginSchema, resetRequestSchema, type FormResult } from "@/lib/auth/schemas";
import { createClient } from "@/lib/supabase/server";

export async function login(values: unknown, next: string | null): Promise<FormResult> {
  const parsed = loginSchema.safeParse(values);
  if (!parsed.success) return fieldErrors(parsed.error);

  const jar = await cookies();
  const failures = parseFailures(jar.get(LOCK_COOKIE)?.value);
  const locked = remainingLockSeconds(failures, Date.now());
  if (locked > 0) return { error: lockMessage(locked) };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") {
      return { error: "이메일 인증이 필요해요. 받은 메일의 링크를 눌러 주세요.", unconfirmedEmail: parsed.data.email };
    }
    if (error.status === 429) return { error: "잠시 후 다시 시도해 주세요." };
    if (error.code !== "invalid_credentials") return { error: "로그인하지 못했어요. 잠시 후 다시 시도해 주세요." };

    const updated = addFailure(failures, Date.now());
    jar.set(LOCK_COOKIE, serializeFailures(updated), {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600,
    });
    const wait = remainingLockSeconds(updated, Date.now());
    return { error: wait > 0 ? lockMessage(wait) : "이메일 또는 비밀번호가 올바르지 않아요." };
  }

  jar.delete(LOCK_COOKIE);
  redirect(safeNext(next) ?? (await destinationAfterLogin(supabase)));
}

export async function resendConfirmation(email: string, next: string | null): Promise<FormResult> {
  const parsed = resetRequestSchema.safeParse({ email });
  if (!parsed.success) return fieldErrors(parsed.error);
  const supabase = await createClient();
  // 초대·서점 가입에서 가입한 경우, 다시 보낸 링크도 그 화면으로 돌아와야 한다
  const path = safeNext(next);
  const origin = (await headers()).get("origin");
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: origin && (path === "/signup" || path?.startsWith("/invite/")) ? `${origin}${path}` : undefined },
  });
  if (error) return { error: "잠시 후 다시 시도해 주세요." };
  return { message: "인증 메일을 다시 보냈어요." };
}
