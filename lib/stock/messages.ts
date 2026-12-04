// 재고 DB 함수의 예외 코드 → 화면 문구, 그리고 화면에 쓰는 이름표
import { E_NOTFOUND } from "@/lib/messages";

export const E_PERM = "이 작업은 대표만 할 수 있어요.";
export const E_VARIANT = "같은 ISBN 도서와 구분할 이름을 넣어 주세요";
export const E_SAVE = "저장하지 못했어요. 잠시 후 다시 시도해 주세요.";
export const wNeg = (n: number) => `재고가 ${n}권이 됩니다. 계속할까요?`;

const MESSAGES: Record<string, string> = {
  AUTH_REQUIRED: "로그인이 필요합니다.",
  NOT_FOUND: E_NOTFOUND,
  SUPPLIER_NOT_FOUND: "매입처를 다시 선택해 주세요.",
  OWNER_ONLY: E_PERM,
  STORE_READ_ONLY: "읽기 전용 상태라 저장할 수 없어요.",
  VARIANT_REQUIRED: E_VARIANT,
  RETURN_MUST_DECREASE: "매입처 반품은 재고를 줄일 때만 고를 수 있어요.",
  SUPPLIER_REQUIRED: "반품할 매입처를 선택해 주세요.",
  ALREADY_LINKED: "이미 반품 전표에 들어간 건입니다",
  SUPPLIER_MISMATCH: "다른 매입처의 조정 건이에요.",
  QTY_MISMATCH: "반품 수량이 조정 수량과 달라요. 새로고침한 뒤 다시 시도해 주세요.",
  DUPLICATE_NAME: "이미 같은 이름의 매입처가 있어요.",
  INVALID_INPUT: "입력값을 확인해 주세요.",
};

export function stockErrorMessage(error: { message: string; details?: string | null }) {
  // E-LIMIT
  if (error.message === "BOOK_LIMIT") {
    return `이번 달 도서 수 한도(${error.details})를 모두 썼어요. 요금제를 바꾸면 더 쓸 수 있어요.`;
  }
  return MESSAGES[error.message] ?? E_SAVE;
}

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
