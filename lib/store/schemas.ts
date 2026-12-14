import { z } from "zod";
import { isValidBusinessNo } from "@/lib/billing/business";

const text = (max: number, label: string) => z.string().trim().max(max, `${label}은(는) ${max}자까지예요.`);

// E-01 매장 정보. 사업자 정보와 서점 설정을 한 번에 저장한다.
export const storeSettingsSchema = z
  .object({
    businessNo: z.string().trim(),
    businessName: text(100, "상호"),
    name: text(50, "서점 이름"),
    representativeName: text(50, "대표자명"),
    address: text(200, "주소"),
    businessType: text(50, "업태"),
    businessItem: text(100, "종목"),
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
  })
  .superRefine((v, ctx) => {
    const fail = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    // 사업자 정보는 비워 둘 수 있지만, 하나라도 넣으면 번호·상호·대표자명이 모두 있어야 한다
    if (hasBusinessInfo(v)) {
      if (!isValidBusinessNo(v.businessNo)) fail("businessNo", "사업자등록번호가 올바르지 않아요. 번호를 다시 확인해 주세요.");
      if (!v.businessName) fail("businessName", "상호를 입력해 주세요.");
      if (!v.representativeName) fail("representativeName", "대표자 이름을 입력해 주세요.");
    }
    if (!v.name && !v.businessName) fail("name", "서점 이름을 입력해 주세요.");
  })
  // 서점 이름을 비우면 상호를 쓴다
  .transform((v) => ({ ...v, name: v.name || v.businessName.slice(0, 50) }));
export type StoreSettingsValues = z.input<typeof storeSettingsSchema>;

export const hasBusinessInfo = (v: Record<"businessNo" | "businessName" | "representativeName" | "businessType" | "businessItem", string>) =>
  [v.businessNo, v.businessName, v.representativeName, v.businessType, v.businessItem].some(Boolean);

export const splitGenres = (value: string) => [...new Set(value.split(",").map((g) => g.trim()).filter(Boolean))];

export const inviteSchema = z.object({ email: z.string().trim().pipe(z.email("이메일 형식을 확인해 주세요.")) });
