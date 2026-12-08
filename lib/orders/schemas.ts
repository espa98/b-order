// 주문·고객 서버 액션 입력 검증 (C-03)
import { z } from "zod";

const MAX_MONEY = 100_000_000;
const money = z.number().int().min(0).max(MAX_MONEY);
const channel = z.enum(["phone", "dm", "visit", "other"]);
const payment = z.enum(["cash", "card", "transfer", "other"]);
const day = z.union([z.literal("").transform(() => null), z.iso.date("날짜를 확인해 주세요.")]);
const optionalId = z.union([z.literal("").transform(() => null), z.uuid()]);

export const orderSchema = z.object({
  customerId: z.uuid("고객을 선택해 주세요."),
  channel,
  assigneeId: z.uuid(),
  memo: z.string().trim().max(500, "메모는 500자까지예요."),
  idemKey: z.uuid(),
  items: z
    .array(z.object({ bookId: z.uuid(), quantity: z.number().int().min(1).max(99, "수량은 1~99권이에요."), unitPrice: money }))
    .min(1, "책을 한 권 이상 담아 주세요")
    .max(100),
});

export const completeSchema = z.object({
  orderId: z.uuid(),
  paymentMethod: payment,
  paidAmount: money,
  allowNegative: z.boolean(),
  /** 매입율이 다른 재고가 있는 도서만: 판매할 로트와 수량 */
  lots: z.array(z.object({ bookId: z.uuid(), lotId: z.uuid(), qty: z.number().int().min(1).max(99) })).max(200).default([]),
});

export const cancelSchema = z.object({
  orderId: z.uuid(),
  reason: z.string().trim().min(1, "취소 사유를 골라 주세요.").max(500),
});

export const returnSchema = z.object({
  saleId: z.uuid(),
  refundAmount: money,
  reason: z.string().trim().min(1, "반품 사유를 적어 주세요.").max(500),
  idemKey: z.uuid(),
  items: z
    .array(
      z.object({ bookId: z.uuid(), quantity: z.number().int().min(1), restockQty: z.number().int().min(0) })
        .refine((i) => i.restockQty <= i.quantity, "재입고 수량은 반품 수량을 넘을 수 없어요."),
    )
    .min(1, "반품할 수량을 넣어 주세요."),
});

export const purchaseSchema = z.object({
  itemId: z.uuid(),
  supplierId: optionalId,
  orderedAt: day,
  expectedAt: day,
  memo: z.string().trim().max(500),
});

export const customerSchema = z.object({
  name: z.string().trim().min(1, "이름을 입력해 주세요.").max(50, "이름은 50자까지예요."),
  phone: z.string().trim().max(20)
    .refine((v) => /^\d{8,12}$/.test(v.replace(/\D/g, "")), "연락처를 숫자 8~12자리로 넣어 주세요."),
  email: z.union([z.literal(""), z.email("이메일 형식을 확인해 주세요.")]),
  favorite_genres: z.array(z.string().max(30)).max(30),
  memo: z.string().trim().max(1000),
  marketing_opt_in: z.boolean(),
});
export type CustomerValues = z.infer<typeof customerSchema>;

export const EMPTY_CUSTOMER: CustomerValues = {
  name: "", phone: "", email: "", favorite_genres: [], memo: "", marketing_opt_in: false,
};
