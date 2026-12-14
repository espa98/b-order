// F-BOOK-11 발주서 입력 검증 (C-03)
import { z } from "zod";

const text = (max: number) => z.string().trim().max(max, `${max}자까지예요.`);

export const purchaseOrderSchema = z.object({
  supplierId: z.uuid("매입처를 선택해 주세요."),
  expectedAt: z.union([z.literal("").transform(() => null), z.iso.date("날짜를 확인해 주세요.")]),
  memo: text(500),
  idemKey: z.uuid(),
  poId: z.uuid().nullable(),
  items: z
    .array(z.object({
      bookId: z.uuid(),
      qty: z.number().int().min(1, "수량은 1 이상이에요.").max(100_000, "수량이 너무 많아요."),
      memo: text(200),
    }))
    .min(1, "발주할 도서를 담아 주세요.")
    .max(200, "한 발주서에는 200건까지예요."),
});
export type PurchaseOrderValues = z.input<typeof purchaseOrderSchema>;
