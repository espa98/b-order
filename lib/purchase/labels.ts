import type { Database } from "@/lib/supabase/database.types";

export type PoStatus = Database["public"]["Enums"]["po_status"];

export const PO_STATUS_LABELS: Record<PoStatus, string> = {
  draft: "작성 중",
  ordered: "발주",
  partial: "일부 입고",
  completed: "입고 완료",
  canceled: "취소",
};

/** 발주서를 팩스로 보낼 수 있는 상태 (F-BOOK-12) */
export const PRINTABLE: readonly PoStatus[] = ["ordered", "partial", "completed"];
