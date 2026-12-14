// E-03 감사 이력: 작업 종류(F-STORE-07), 대상, 변경 내용을 사람이 읽는 말로 바꾼다.
import { formatWon } from "@/lib/format";
import { ADJUST_REASONS } from "@/lib/stock/messages";

export const AUDIT_KINDS = {
  stock: { label: "재고 조정", actions: ["stock.adjust"] },
  return: { label: "판매 반품", actions: ["sale.return"] },
  invite: { label: "직원 초대", actions: ["member.invite", "member.invite_resend", "member.invite_cancel", "invitation_accepted"] },
  remove: { label: "직원 해제", actions: ["member.remove"] },
  ownership: { label: "대표 양도", actions: ["ownership.request", "ownership.cancel", "ownership.accept", "ownership.decline"] },
  merge: { label: "고객 병합", actions: ["customer.merge"] },
  settings: { label: "설정 변경", actions: ["store.update"] },
  supplier_return: { label: "매입처 반품", actions: ["supplier_return.create"] },
  purchase: { label: "발주", actions: ["purchase_order.confirm", "purchase_order.cancel"] },
} as const;
export type AuditKind = keyof typeof AUDIT_KINDS;

const ACTION_LABELS: Record<string, string> = {
  "stock.adjust": "재고 조정", "sale.return": "판매 반품",
  "member.invite": "직원 초대", "member.invite_resend": "초대 재발송", "member.invite_cancel": "초대 취소",
  invitation_accepted: "초대 수락", "member.remove": "직원 해제",
  "ownership.request": "대표 양도 요청", "ownership.cancel": "대표 양도 취소",
  "ownership.accept": "대표 양도 수락", "ownership.decline": "대표 양도 거절",
  "customer.merge": "고객 병합", "store.update": "설정 변경", "supplier_return.create": "매입처 반품",
  "purchase_order.confirm": "발주 확정", "purchase_order.cancel": "발주 취소",
};

const SETTING_LABELS: Record<string, string> = {
  name: "서점 이름", logo_url: "로고", address: "주소", phone: "연락처", fax: "팩스", business_hours: "영업시간",
  order_prefix: "주문번호 접두어", pickup_hold_days: "보관 일수", pickup_message_template: "수령 안내 문구", genres: "선호 장르",
};

export type AuditRow = { action: string; target_id: string | null; detail: unknown };

/** 화면이 미리 조회해 둔 이름들. 키는 audit_logs.target_id 또는 detail 안의 id */
export type AuditNames = {
  books: Map<string, string>;
  sales: Map<string, string>;
  customers: Map<string, string>;
  suppliers: Map<string, string>;
  invitations: Map<string, string>;
  users: Map<string, string>;
};

const shown = (value: unknown) => {
  if (value === null || value === undefined || value === "") return "없음";
  if (Array.isArray(value)) return value.join(", ") || "없음";
  return String(value);
};

export function describeAudit(row: AuditRow, names: AuditNames) {
  const detail = (row.detail ?? {}) as Record<string, unknown>;
  const id = row.target_id ?? "";
  const user = (value: unknown) => names.users.get(String(value)) ?? "-";
  let target = "-";
  let change = "";

  switch (row.action) {
    case "stock.adjust": {
      target = names.books.get(id) ?? "-";
      const onHand = detail.on_hand as { old: number; new: number } | undefined;
      change = [ADJUST_REASONS[detail.reason as keyof typeof ADJUST_REASONS], onHand && `보유 ${onHand.old} → ${onHand.new}`, detail.memo]
        .filter(Boolean).join(" · ");
      break;
    }
    case "sale.return": {
      target = names.sales.get(id) ?? "-";
      const items = (detail.items ?? []) as { quantity: number }[];
      change = [`${items.reduce((sum, i) => sum + i.quantity, 0)}권`, `환불 ${formatWon(Number(detail.refund_amount ?? 0))}`, detail.reason]
        .filter(Boolean).join(" · ");
      break;
    }
    case "member.invite":
    case "member.invite_resend":
    case "member.invite_cancel":
    case "invitation_accepted":
      target = String(detail.email ?? names.invitations.get(id) ?? "-");
      break;
    case "member.remove":
      target = String(detail.name ?? "-");
      change = `담당 주문 ${Number(detail.orders_moved ?? 0)}건을 대표에게`;
      break;
    case "ownership.request":
    case "ownership.cancel":
    case "ownership.accept":
    case "ownership.decline":
      if (detail.to_user_id) target = user(detail.to_user_id);
      if (row.action === "ownership.accept") change = `대표 ${user(detail.from_user_id)} → ${user(detail.to_user_id)}`;
      break;
    case "customer.merge":
      target = names.customers.get(id) ?? "-";
      change = `${names.customers.get(String(detail.from)) ?? "다른 고객"} 기록을 합침`;
      break;
    case "store.update":
      target = "매장 정보";
      change = Object.entries(detail as Record<string, { old: unknown; new: unknown }>)
        .map(([key, v]) => key === "logo_url"
          ? `로고 ${v.new ? "변경" : "삭제"}`
          : `${SETTING_LABELS[key] ?? key}: ${shown(v.old)} → ${shown(v.new)}`)
        .join(" / ");
      break;
    case "purchase_order.confirm":
    case "purchase_order.cancel":
      target = String(detail.po_no ?? "-");
      change = String(detail.reason ?? "");
      break;
    case "supplier_return.create":
      target = names.suppliers.get(String(detail.supplier_id)) ?? "-";
      change = `품목 ${((detail.items ?? []) as unknown[]).length}건`;
      break;
  }
  return { label: ACTION_LABELS[row.action] ?? row.action, target, change };
}
