import { z } from "zod";

const text = (max: number, label: string) => z.string().trim().max(max, `${label}은(는) ${max}자까지예요.`);

export const storeSettingsSchema = z.object({
  name: text(50, "서점 이름").min(1, "서점 이름을 입력해 주세요."),
  address: text(200, "주소"),
  phone: text(20, "연락처"),
  fax: text(20, "팩스"),
  businessHours: text(200, "영업시간"),
  orderPrefix: z.string().trim().regex(/^[A-Z]{2,4}$/, "영문 대문자 2~4자로 입력해 주세요."),
  holdDays: z.string().trim().refine((v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 60, "1~60일로 입력해 주세요."),
  template: text(500, "안내 문구").min(1, "안내 문구를 입력해 주세요."),
  genres: z.string().refine((v) => {
    const list = splitGenres(v);
    return list.length <= 30 && list.every((g) => g.length <= 30);
  }, "장르는 30개까지, 하나에 30자까지예요."),
});
export type StoreSettingsValues = z.infer<typeof storeSettingsSchema>;

export const splitGenres = (value: string) => [...new Set(value.split(",").map((g) => g.trim()).filter(Boolean))];

export const inviteSchema = z.object({ email: z.string().trim().pipe(z.email("이메일 형식을 확인해 주세요.")) });
