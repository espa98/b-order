import { z } from "zod";

const email = z.email("이메일 형식을 확인해 주세요.");
const password = z.string().min(8, "비밀번호는 8자 이상이어야 해요.").max(72, "비밀번호가 너무 길어요.");
const name = z.string().trim().min(1, "이름을 입력해 주세요.").max(50, "이름은 50자까지예요.");

export const loginSchema = z.object({ email, password });
export const resetRequestSchema = z.object({ email });

const confirmed = <T extends { password: string; passwordConfirm: string }>(v: T) =>
  v.password === v.passwordConfirm;
const mismatch = { message: "비밀번호가 서로 달라요.", path: ["passwordConfirm"] };

export const newPasswordSchema = z
  .object({ password, passwordConfirm: z.string() })
  .refine(confirmed, mismatch);

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "현재 비밀번호를 입력해 주세요."),
    password,
    passwordConfirm: z.string(),
  })
  .refine(confirmed, mismatch);

export const signupSchema = z
  .object({
    name,
    password,
    passwordConfirm: z.string(),
    agree: z.boolean().refine((v) => v, "약관과 개인정보 처리에 동의해 주세요."),
  })
  .refine(confirmed, mismatch);

export const profileSchema = z.object({
  name,
  phone: z.string().trim().max(20, "연락처는 20자까지예요."),
});

/** 서버 액션 공통 결과 (C-03) */
export type FormResult = {
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
  unconfirmedEmail?: string;
};

export function fieldErrors(error: z.ZodError): FormResult {
  return {
    fieldErrors: Object.fromEntries(error.issues.map((i) => [String(i.path[0]), i.message])),
  };
}
