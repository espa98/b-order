export function formatWon(amount: number) {
  return `${amount.toLocaleString("ko-KR")}원`;
}

/** 목록용: 010-****-1234 (C-08) */
export function maskPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return "****";
  return `${digits.slice(0, 3)}-****-${digits.slice(-4)}`;
}

export type StockState = { tone: "ok" | "low" | "none"; label: string };

/** 화면구조 4장 StockBadge 규칙. 미입고 판매(보유 음수)가 가장 우선한다. */
export function stockState(onHand: number, available: number, safetyStock: number): StockState {
  if (onHand < 0) return { tone: "none", label: `미입고 판매 ${-onHand}권` };
  if (available <= 0) return { tone: "none", label: "없음" };
  if (available <= safetyStock) return { tone: "low", label: `부족 ${available}` };
  return { tone: "ok", label: `재고 ${available}` };
}

/** 남은 시간 hh:mm (지원 접근). 지났으면 00:00, 분은 올림 */
export function formatRemaining(until: string, now = Date.now()) {
  const minutes = Math.max(Math.ceil((new Date(until).getTime() - now) / 60_000), 0);
  const two = (v: number) => String(v).padStart(2, "0");
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}
