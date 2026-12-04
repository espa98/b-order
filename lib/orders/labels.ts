import type { Database } from "@/lib/supabase/database.types";

export type OrderStatusValue = Database["public"]["Enums"]["order_status"];
export type OrderChannel = Database["public"]["Enums"]["order_channel"];
export type PaymentMethod = Database["public"]["Enums"]["payment_method"];

export const STATUS_LABELS: Record<OrderStatusValue, string> = {
  received: "접수", confirmed: "확인", awaiting_stock: "입고대기", ready: "수령가능",
  completed: "완료", canceled: "취소", returned: "반품",
};
export const CHANNEL_LABELS: Record<OrderChannel, string> = { phone: "전화", dm: "DM", visit: "방문", other: "기타" };
export const PAYMENT_LABELS: Record<PaymentMethod, string> = { cash: "현금", card: "카드", transfer: "계좌이체", other: "기타" };
export const CANCEL_REASONS = ["고객 요청", "입고 불가", "연락 두절", "기타"] as const;

export type OrderAction = "confirm" | "await" | "reserve" | "ready" | "complete" | "message" | "cancel" | "return";

/** 상태별 버튼 (F-ORD-03 표). 읽기 전용 서점은 수령가능 주문의 완료만 (BR-08). */
export function orderActions(status: OrderStatusValue, { owner, writable }: { owner: boolean; writable: boolean }): OrderAction[] {
  const table: Record<OrderStatusValue, OrderAction[]> = {
    received: ["confirm", "await", "cancel"],
    confirmed: ["ready", "complete", "cancel"],
    awaiting_stock: ["reserve", "ready", "complete", "cancel"],
    ready: ["complete", "message", "cancel"],
    completed: owner ? ["return"] : [],
    canceled: [],
    returned: [],
  };
  if (writable) return table[status];
  return status === "ready" ? ["complete", "message"] : [];
}
