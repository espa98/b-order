// P-04 서점 가입의 입력 검사와 기본값
import { z } from "zod";

export const TRIAL_DAYS = 30;

export const accountSchema = z
  .object({
    name: z.string().trim().min(1, "이름을 입력해 주세요.").max(50, "이름은 50자까지예요."),
    email: z.string().trim().pipe(z.email("이메일 형식을 확인해 주세요.")),
    password: z.string().min(8, "비밀번호는 8자 이상이어야 해요.").max(72, "비밀번호가 너무 길어요."),
    passwordConfirm: z.string(),
    agree: z.boolean().refine((v) => v, "약관과 개인정보 처리 위탁에 동의해 주세요."),
  })
  .refine((v) => v.password === v.passwordConfirm, { message: "비밀번호가 서로 달라요.", path: ["passwordConfirm"] });
export type AccountValues = z.infer<typeof accountSchema>;

export const storeInfoSchema = z.object({
  name: z.string().trim().min(1, "서점 이름을 입력해 주세요.").max(50, "서점 이름은 50자까지예요."),
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{2,29}$/, "영문 소문자·숫자·하이픈 3~30자로 입력해 주세요."),
  prefix: z.string().trim().regex(/^[A-Z]{2,4}$/, "영문 대문자 2~4자로 입력해 주세요."),
});
export type StoreInfoValues = z.infer<typeof storeInfoSchema>;

/** 기본 접두어 = 슬러그 앞 2자 대문자. 글자가 모자라면 OB */
export function defaultPrefix(slug: string) {
  const letters = slug.replace(/[^a-z]/gi, "").slice(0, 2).toUpperCase();
  return letters.length === 2 ? letters : "OB";
}
