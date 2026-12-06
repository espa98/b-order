import { z } from "zod";

const email = z.string().trim().pipe(z.email("이메일 형식을 확인해 주세요."));

export const pilotStoreSchema = z.object({
  name: z.string().trim().min(1, "서점 이름을 입력해 주세요.").max(50, "서점 이름은 50자까지예요."),
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{2,29}$/, "영문 소문자·숫자·하이픈 3~30자로 입력해 주세요."),
  prefix: z.string().trim().regex(/^[A-Z]{2,4}$/, "영문 대문자 2~4자로 입력해 주세요."),
  email,
});
export type PilotStoreValues = z.infer<typeof pilotStoreSchema>;

export const ownerEmailSchema = z.object({ email });

const reason = z.string().trim().min(1, "사유를 입력해 주세요.").max(500, "사유는 500자까지예요.");
export const storeActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("suspend"), reason }),
  z.object({ kind: z.literal("unsuspend"), reason }),
  z.object({ kind: z.literal("trial"), reason, days: z.coerce.number().int().min(1, "1~90일로 입력해 주세요.").max(90, "1~90일로 입력해 주세요.") }),
  z.object({ kind: z.literal("billing"), reason, days: z.coerce.number().int().min(1, "1~90일로 입력해 주세요.").max(90, "1~90일로 입력해 주세요.") }),
  z.object({ kind: z.literal("plan"), reason, plan: z.string().min(1, "요금제를 골라 주세요.") }),
  z.object({ kind: z.literal("owner"), reason, userId: z.uuid("새 대표를 골라 주세요.") }),
]);
export type StoreAction = z.infer<typeof storeActionSchema>["kind"];

/** datetime-local 값은 서울 시각이다 */
const seoulTime = z.string().regex(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})?$/, "시각을 확인해 주세요.")
  .transform((v) => (v ? `${v}:00+09:00` : undefined));
export const noticeSchema = z.object({
  title: z.string().trim().min(1, "제목을 입력해 주세요.").max(100, "제목은 100자까지예요."),
  body: z.string().trim().min(1, "본문을 입력해 주세요.").max(1000, "본문은 1,000자까지예요."),
  startsAt: seoulTime,
  endsAt: seoulTime,
}).refine((v) => !v.endsAt || new Date(v.endsAt) > new Date(v.startsAt ?? Date.now()), "노출 끝은 시작보다 뒤여야 해요.");

export const splitSlugs = (value: string) => [...new Set(value.split(/[,\s]+/).map((s) => s.toLowerCase()).filter(Boolean))];

export const settingsSchema = z.object({
  yes24DataToAi: z.boolean(),
  reservedSlugs: z.string().transform(splitSlugs)
    .refine((list) => list.length <= 200 && list.every((s) => /^[a-z0-9-]{1,30}$/.test(s)), "예약어는 영문 소문자·숫자·하이픈 30자 이하로, 200개까지예요."),
  defaultPlan: z.string().min(1),
});

const count = (min: number, max: number, message: string) =>
  z.string().trim().regex(/^\d+$/, message).transform(Number).pipe(z.number().min(min, message).max(max, message));
export const planLimitSchema = z.object({
  plan: z.string().min(1),
  maxMembers: count(1, 1000, "계정 수는 1~1,000이에요."),
  /** 빈 칸 = 무제한 */
  maxBooks: z.union([z.string().trim().length(0).transform(() => null), count(1, 10_000_000, "도서 수는 1 이상이거나 빈 칸(무제한)이에요.")]),
  maxAi: count(0, 10_000_000, "AI 한도는 0 이상의 숫자예요."),
});
