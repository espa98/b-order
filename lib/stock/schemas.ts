// 서버 액션 입력 검증 (C-03). 폼 값은 문자열로 받아 여기서 숫자·null로 바꾼다.
import { z } from "zod";

const MAX_MONEY = 100_000_000;
const MAX_QTY = 100_000;

const text = (max: number) => z.string().trim().max(max, `${max}자까지예요.`);
const money = (label: string) =>
  z.string().trim().regex(/^\d+$/, `${label}는 0 이상의 숫자로 넣어 주세요.`).transform(Number)
    .pipe(z.number().max(MAX_MONEY, `${label}가 너무 커요.`));
const optionalMoney = (label: string) => z.union([z.literal("").transform(() => null), money(label)]);
const optionalId = z.union([z.literal("").transform(() => null), z.uuid()]);
const day = z.iso.date("날짜를 확인해 주세요.");

const tags = z
  .string()
  .max(200, "태그가 너무 길어요.")
  .transform((v) => v.split(",").map((t) => t.trim()).filter(Boolean));

const bookSettings = {
  title: text(200).min(1, "제목을 입력해 주세요."),
  author: text(200),
  variant_label: text(30),
  price: money("판매가"),
  safety_stock: optionalMoney("안전 재고").transform((v) => v ?? 0),
  default_supplier_id: optionalId,
  tags,
  memo: text(1000),
};

export const bookCreateSchema = z.object({
  isbn13: z.string().trim().transform((v) => v.replace(/[\s-]/g, "")).pipe(z.string().regex(/^(\d{13})?$/, "ISBN은 13자리 숫자예요.")),
  yes24_goods_no: text(30),
  publisher: text(100),
  list_price: optionalMoney("정가"),
  ...bookSettings,
});
export type BookCreateValues = z.input<typeof bookCreateSchema>;

export const bookEditSchema = z.object(bookSettings);
export type BookEditValues = z.input<typeof bookEditSchema>;

export const supplierSchema = z.object({
  name: text(50).min(1, "이름을 입력해 주세요."),
  kind: text(20),
  contact: text(50),
  phone: text(20),
  memo: text(500),
  // 거래처 식별 정보 (FR-B16). 사업자번호 체크 숫자는 DB 함수가 검사한다
  fax: text(20),
  email: z.union([z.literal(""), z.string().trim().pipe(z.email("이메일 형식을 확인해 주세요."))]),
  business_no: z.string().trim().regex(/^(\d{3}-?\d{2}-?\d{5})?$/, "사업자등록번호 10자리를 넣어 주세요."),
  partner_code: text(30),
  address: text(200),
});
export type SupplierValues = z.input<typeof supplierSchema>;

export const receiptSchema = z.object({
  supplierId: z.uuid("매입처를 선택해 주세요."),
  receivedAt: day,
  invoiceNo: text(50).min(1, "명세서 번호를 입력해 주세요."),
  idemKey: z.uuid(),
  items: z
    .array(z.object({
      bookId: z.uuid(),
      qty: z.number().int().min(1, "수량은 1 이상이에요.").max(MAX_QTY),
      unitCost: z.number().int().min(0).max(MAX_MONEY).nullable(),
      purchaseRate: z.number().min(0, "매입율은 0~100이에요.").max(100, "매입율은 0~100이에요.")
        .refine((v) => Number.isInteger(v * 10), "매입율은 소수 첫째 자리까지예요.").nullable(),
    }))
    .min(1, "입고할 도서를 담아 주세요.")
    .max(200, "한 전표에는 200건까지예요."),
});

export const cancelReceiptSchema = z.object({
  receiptId: z.uuid(),
  reason: text(200).min(1, "취소 사유를 입력해 주세요."),
});

export const adjustSchema = z
  .object({
    bookId: z.uuid(),
    delta: z.number().int().min(-MAX_QTY).max(MAX_QTY).refine((v) => v !== 0, "증감 수량을 넣어 주세요."),
    reason: z.enum(["stock_count", "damage_loss", "supplier_return", "receipt_error", "other"]),
    supplierId: optionalId,
    memo: text(500),
    lotId: optionalId,
    idemKey: z.uuid(),
  })
  .refine((v) => v.reason !== "other" || v.memo, { message: "기타 사유는 메모를 적어 주세요.", path: ["memo"] })
  .refine((v) => v.reason !== "supplier_return" || v.delta < 0, { message: "매입처 반품은 감소만 가능해요.", path: ["delta"] })
  .refine((v) => v.reason !== "supplier_return" || v.supplierId, { message: "매입처를 선택해 주세요.", path: ["supplierId"] });

export const supplierReturnSchema = z.object({
  supplierId: z.uuid("매입처를 선택해 주세요."),
  returnedAt: day,
  memo: text(500),
  items: z
    .array(z.object({
      movementId: z.uuid(),
      qty: z.number().int().min(1),
      unitCost: z.number().int().min(0).max(MAX_MONEY).nullable(),
    }))
    .min(1, "반품할 건을 골라 주세요.")
    .max(200),
});

export function firstError(error: z.ZodError) {
  return error.issues[0]?.message ?? "입력값을 확인해 주세요.";
}
