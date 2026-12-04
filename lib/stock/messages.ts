// 재고 화면의 문구와 이름표. DB 오류 코드 → 문구는 lib/errors.ts.
export { E_PERM, E_SAVE, E_VARIANT } from "@/lib/errors";

export const wNeg = (n: number) => `재고가 ${n}권이 됩니다. 계속할까요?`;

export const ADJUST_REASONS = {
  stock_count: "실사 차이",
  damage_loss: "파손·분실",
  supplier_return: "매입처 반품",
  receipt_error: "입고 오류",
  other: "기타",
} as const;

export const MOVEMENT_LABELS = {
  receive: "입고",
  adjust: "조정",
  reserve: "예약",
  release: "예약 해제",
  sale: "판매",
  sale_return: "반품(손님)",
} as const;

export const SUPPLIER_KINDS = ["출판사", "도매상", "총판", "개인", "기타"] as const;
