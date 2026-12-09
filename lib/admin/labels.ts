export const STORE_STATUS_LABELS = {
  trial: "체험", active: "사용 중", past_due: "결제 실패(유예)", read_only: "읽기 전용", suspended: "정지", closed: "해지",
} as const;

export const SERVICE_LABELS: Record<string, string> = { yes24: "예스24", library: "정보나루", ai: "AI", payment: "결제" };
