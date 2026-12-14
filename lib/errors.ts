// DB 함수가 던지는 오류 코드 → 화면 문구 (요구사항 정의서 0.4의 E-*, 기능별 예외 문구)
import { E_NOTFOUND } from "@/lib/messages";

export const E_AUTH = "로그인이 필요합니다.";
export const E_PERM = "이 작업은 대표만 할 수 있어요.";
export const E_VARIANT = "같은 ISBN 도서와 구분할 이름을 넣어 주세요";
export const E_SAVE = "저장하지 못했어요. 잠시 후 다시 시도해 주세요.";

export type DbError = { message: string; details?: string | null };

const MESSAGES: Record<string, string> = {
  // 공통
  AUTH_REQUIRED: E_AUTH,
  NOT_FOUND: E_NOTFOUND,
  FORBIDDEN: E_PERM,
  OWNER_ONLY: E_PERM,
  STORE_READ_ONLY: "읽기 전용 상태라 저장할 수 없어요.",
  INVALID_INPUT: "입력값을 확인해 주세요.",
  // 도서·재고
  SUPPLIER_NOT_FOUND: "매입처를 다시 선택해 주세요.",
  VARIANT_REQUIRED: E_VARIANT,
  RETURN_MUST_DECREASE: "매입처 반품은 재고를 줄일 때만 고를 수 있어요.",
  SUPPLIER_REQUIRED: "반품할 매입처를 선택해 주세요.",
  ALREADY_LINKED: "이미 반품 전표에 들어간 건입니다",
  SUPPLIER_MISMATCH: "다른 매입처의 조정 건이에요.",
  QTY_MISMATCH: "반품 수량이 조정 수량과 달라요. 새로고침한 뒤 다시 시도해 주세요.",
  DUPLICATE_NAME: "이미 같은 이름의 매입처가 있어요.",
  RECEIPT_CANCELED: "이미 취소한 전표예요. 새로고침해 주세요.",
  LOT_REQUIRED: "매입율이 다른 재고가 있어요. 매입율을 골라 주세요.",
  LOT_QTY_MISMATCH: "매입율별 수량의 합이 주문 수량과 같아야 해요.",
  INVALID_BUSINESS_NO: "사업자등록번호가 올바르지 않아요. 번호를 다시 확인해 주세요.",
  // 발주
  NO_PO_ITEMS: "발주할 도서를 담아 주세요.",
  PO_NOT_DRAFT: "확정한 발주서는 고칠 수 없어요.",
  // 주문·판매
  NO_ITEMS: "책을 한 권 이상 담아 주세요",
  CUSTOMER_NOT_FOUND: "고객을 다시 선택해 주세요.",
  ASSIGNEE_NOT_FOUND: "담당자를 다시 선택해 주세요.",
  BOOK_INACTIVE: "판매를 중지한 도서가 담겨 있어요.",
  INVALID_TRANSITION: "지금 상태에서는 할 수 없는 작업이에요. 새로고침해 주세요.",
  NOT_FULLY_RESERVED: "모든 책이 예약된 주문만 바꿀 수 있어요.",
  NEEDS_PRESALE_CONFIRM: "재고가 부족한 책이 있어요. 입고 전 판매로 처리할까요?",
  ORDER_COMPLETED: "완료된 주문은 반품으로 처리해 주세요",
  RETURN_QTY_EXCEEDED: "반품할 수 있는 수량을 넘었어요.",
  REFUND_EXCEEDED: "환불 금액이 남은 판매 금액보다 커요.",
  ALREADY_MERGED: "이미 병합한 고객이에요.",
  // 고객·입고 안내
  DUPLICATE_PHONE: "이미 등록된 손님이에요.",
  ALREADY_WATCHING: "이미 입고 안내 대상이에요.",
  // 슈퍼유저 콘솔
  ADMIN_ONLY: "슈퍼유저만 할 수 있어요.",
  SLUG_TAKEN: "이미 사용 중인 주소예요.",
  SLUG_RESERVED: "예약된 주소라 쓸 수 없어요.",
  REASON_REQUIRED: "사유를 입력해 주세요.",
  OWNER_EXISTS: "이미 대표가 있어요. 대표 교체를 이용해 주세요.",
  STORE_UNAVAILABLE: "지금 상태의 서점에는 초대를 보낼 수 없어요.",
  ALREADY_SUSPENDED: "이미 정지한 서점이에요.",
  NOT_SUSPENDED: "정지한 서점이 아니에요.",
  NOT_TRIAL: "체험 중인 서점만 연장할 수 있어요.",
  SAME_PLAN: "이미 그 요금제예요.",
  // 구독·해지
  BUSINESS_INFO_REQUIRED: "결제 수단을 등록하려면 사업자 정보를 먼저 저장해 주세요.",
  PLAN_UNAVAILABLE: "지금 고를 수 없는 요금제예요. 가격이 정해지면 바꿀 수 있어요.",
  PILOT_PLAN: "파일럿 서점은 요금제를 직접 바꿀 수 없어요. 문의해 주세요.",
  OVER_LIMIT: "지금 사용량이 그 요금제의 한도보다 많아요. 도서나 계정을 줄인 뒤 바꿔 주세요.",
  ALREADY_CANCELED: "이미 해지를 예약했어요.",
  NOT_CANCELED: "해지를 예약한 상태가 아니에요.",
  NOT_BILLING: "결제 중인 서점만 연장할 수 있어요.",
  NOT_PAID: "결제가 완료된 청구서만 환불로 기록할 수 있어요.",
  PRICE_UNSET: "가격이 정해지지 않은 공개 요금제가 있어 청구를 시작할 수 없어요.",
  NOT_PURGEABLE: "삭제할 수 없는 서점이에요.",
  // 서점 가입·지원 접근
  EMAIL_NOT_CONFIRMED: "이메일 인증이 필요해요. 받은 메일의 링크를 눌러 주세요.",
  SUPPORT_NOT_ALLOWED: "대표의 허용이 필요해요",
  // 직원·대표 양도
  ALREADY_MEMBER: "이미 함께하고 있어요",
  INVITE_CLOSED: "이미 수락했거나 취소한 초대예요. 새로고침해 주세요.",
  CANNOT_REMOVE_OWNER: "대표는 해제할 수 없어요. 먼저 대표를 양도해 주세요.",
  NOT_STAFF: "받을 직원을 다시 선택해 주세요.",
  TRANSFER_PENDING: "진행 중인 양도 요청이 있어요.",
  TRANSFER_NOT_PENDING: "이미 처리된 요청이에요. 새로고침해 주세요.",
  TRANSFER_EXPIRED: "만료된 요청이에요.",
};

/** after: 팔고 난 뒤의 보유, reserved_others: 다른 주문이 예약한 수량 */
export type PresaleShortage = {
  book_id: string; book_code: string; title: string; on_hand: number; after: number; reserved_others: number;
};

/** complete_order의 NEEDS_PRESALE_CONFIRM에 실린 부족 도서 목록 (M-03) */
export function presaleShortages(error: DbError): PresaleShortage[] {
  if (error.message !== "NEEDS_PRESALE_CONFIRM" || !error.details) return [];
  try {
    return JSON.parse(error.details) as PresaleShortage[];
  } catch {
    return [];
  }
}

export function errorMessage(error: DbError) {
  if (error.message === "ALREADY_HAS_STORE") {
    return `이 계정은 이미 ${error.details} 소속이에요. 다른 이메일로 가입해 주세요.`;
  }
  // E-LIMIT
  if (error.message === "BOOK_LIMIT") {
    return `이번 달 도서 수 한도(${error.details})를 모두 썼어요. 요금제를 바꾸면 더 쓸 수 있어요.`;
  }
  if (error.message === "MEMBER_LIMIT") {
    return `이번 달 계정 수 한도(${error.details})를 모두 썼어요. 요금제를 바꾸면 더 쓸 수 있어요.`;
  }
  const shortages = presaleShortages(error);
  if (shortages.length) {
    const negative = shortages.filter((s) => s.after < 0).map((s) => `${s.book_code} ${s.after}권`);
    const held = shortages.filter((s) => s.reserved_others > 0).map((s) => `${s.book_code} ${s.reserved_others}권`);
    return [
      "재고가 부족한 책이 있어요.",
      held.length && `다른 주문에 예약된 책: ${held.join(", ")}.`,
      negative.length ? `입고 전 판매로 처리하면 재고가 ${negative.join(", ")}이 됩니다.` : "그래도 판매할까요?",
    ].filter(Boolean).join(" ");
  }
  return MESSAGES[error.message] ?? E_SAVE;
}
