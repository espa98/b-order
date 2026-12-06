// 결제 상태를 화면 문구로 바꾸는 순수 함수 (UF-18, E-04)
export const dayMs = 86_400_000;

/** 올림. 오늘 끝나면 1. 이미 지났으면 0. */
export const daysLeft = (until: string | null, now = Date.now()) =>
  until ? Math.max(Math.ceil((new Date(until).getTime() - now) / dayMs), 0) : null;

export function pastDueText(graceUntil: string | null, now = Date.now()) {
  const days = daysLeft(graceUntil, now);
  return days === null ? "결제에 실패했어요." : `결제에 실패했어요. ${days}일 안에 결제 수단을 바꿔 주세요.`;
}

/** 한 달 뒤 같은 날(말일은 말일로) — 화면 안내용. DB의 interval '1 month'와 같은 규칙 */
export function addMonth(date: Date) {
  const next = new Date(date);
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, last));
  return next;
}
