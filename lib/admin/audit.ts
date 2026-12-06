// A-02·A-08 플랫폼 감사 이력을 사람이 읽는 말로 바꾼다.
const ACTION_LABELS: Record<string, string> = {
  "platform.store_create": "파일럿 서점 생성", "platform.owner_invite": "대표 초대",
  "platform.suspend": "서점 정지", "platform.unsuspend": "정지 해제", "platform.trial_extend": "체험 연장",
  "platform.plan_change": "요금제 변경", "platform.owner_replace": "대표 교체",
  "platform.notice_create": "공지 등록", "platform.notice_delete": "공지 삭제",
  "platform.billing_extend": "결제 수동 연장", "platform.refund_record": "환불 기록", "platform.billing_enabled": "청구 시작 스위치",
  "platform.settings_update": "플랫폼 설정 변경", "platform.plan_limits": "요금제 한도 변경",
  integrity_alert: "재고 정합성 알림", support_view: "지원 접근 열람",
};

type Values = Record<string, unknown>;
const SETTING_LABELS: Record<string, string> = {
  yes24_data_to_ai: "예스24 응답 AI 전송", reserved_slugs: "예약 슬러그", default_plan_id: "기본 요금제",
  max_members: "계정 수", max_books: "도서 수", max_ai_per_month: "월 AI",
};

const shown = (value: unknown) => {
  if (value === null || value === undefined) return "무제한";
  if (typeof value === "boolean") return value ? "켬" : "끔";
  return Array.isArray(value) ? value.join(", ") || "없음" : String(value);
};

const diff = (before: Values, after: Values) =>
  Object.keys(after)
    .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    .map((k) => `${SETTING_LABELS[k] ?? k}: ${shown(before[k])} → ${shown(after[k])}`)
    .join(" / ");

/** userName은 대표 교체의 id를 이름으로 바꾼다 */
export function describePlatformAudit(row: { action: string; detail: unknown }, userName: (id: string) => string = () => "-") {
  const detail = (row.detail ?? {}) as Values;
  let change = "";
  switch (row.action) {
    case "platform.store_create":
      change = `${detail.name} (/s/${detail.slug})`;
      break;
    case "platform.owner_invite":
      change = String(detail.email ?? "");
      break;
    case "platform.trial_extend":
      change = `${detail.days}일 연장`;
      break;
    case "platform.plan_change": {
      const plan = detail.plan as { old: string; new: string };
      change = `${plan.old} → ${plan.new}`;
      break;
    }
    case "platform.owner_replace":
      change = `${userName(String(detail.from_user_id))} → ${userName(String(detail.to_user_id))}`;
      break;
    case "platform.notice_create":
    case "platform.notice_delete":
      change = String(detail.title ?? "");
      break;
    case "platform.settings_update":
      change = diff(detail.old as Values, detail.new as Values);
      break;
    case "platform.plan_limits":
      change = `${detail.plan}: ${diff(detail.old as Values, detail.new as Values)}`;
      break;
    case "support_view":
      change = String(detail.screen ?? "");
      break;
    case "integrity_alert":
      change = `${detail.book_code}: 보유 ${detail.on_hand}(이력 ${detail.movements}), 예약 ${detail.reserved}(주문 ${detail.order_items})`;
      break;
  }
  return {
    label: ACTION_LABELS[row.action] ?? row.action,
    change: [change, detail.reason && `사유: ${detail.reason}`].filter(Boolean).join(" · "),
  };
}
