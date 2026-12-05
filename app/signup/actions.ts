"use server";

// P-04 서점 가입. 서점 생성·소속 검사는 create_store 함수가 한다.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { accountSchema, storeInfoSchema } from "@/lib/auth/signup";
import { fieldErrors, type FormResult } from "@/lib/auth/schemas";
import { errorMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

export type SignupResult = FormResult & { exists?: boolean };

export async function createAccount(values: unknown): Promise<SignupResult> {
  const parsed = accountSchema.safeParse(values);
  if (!parsed.success) return fieldErrors(parsed.error);
  const { name, email, password } = parsed.data;
  const origin = (await headers()).get("origin");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: name }, emailRedirectTo: origin ? `${origin}/signup` : undefined },
  });
  if (error?.code === "user_already_exists" || data.user?.identities?.length === 0) {
    return { error: "이미 가입된 이메일이에요. 로그인해 주세요.", exists: true };
  }
  if (error) return { error: "가입하지 못했어요. 잠시 후 다시 시도해 주세요." };
  if (data.session) redirect("/signup");
  return { message: "인증 메일을 보냈어요. 메일의 링크를 누르면 서점 정보를 입력할 수 있어요." };
}

export type SlugCheck = { available: boolean; reason?: "TAKEN" | "RESERVED" | "INVALID"; suggestions: string[] };

export async function checkSlug(slug: string): Promise<SlugCheck | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("check_store_slug", { p_slug: String(slug).slice(0, 40) });
  return error ? null : (data as SlugCheck);
}

export async function createMyStore(values: unknown): Promise<FormResult> {
  const parsed = storeInfoSchema.safeParse(values);
  if (!parsed.success) return fieldErrors(parsed.error);
  const { name, slug, prefix } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_store", { p_name: name, p_slug: slug, p_prefix: prefix });
  if (error) return { error: errorMessage(error) };
  redirect(`/s/${slug}`);
}
