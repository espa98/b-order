// M-06 수령 안내 문구 (F-ORD-05). 발송은 직원이 직접 한다.
import { formatWon } from "@/lib/format";

export type PickupValues = {
  customerName: string;
  titles: string[];
  quantity: number;
  amount: number;
  storeName: string;
  businessHours: string | null;
  readyAt: string | null;
  holdDays: number;
};

/** 보관 마감일 = ready_at + 보관 일수 (서울 날짜) */
export function pickupDeadline(readyAt: string, holdDays: number) {
  const date = new Date(new Date(readyAt).getTime() + holdDays * 86_400_000);
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" }).format(date);
}

/** 수령가능이 된 날을 1일째로 센 오늘의 날수 (서울 날짜 기준). today는 yyyy-MM-dd */
export function readyDayCount(readyAt: string, today: string) {
  const readyDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(readyAt));
  return Math.round((Date.parse(today) - Date.parse(readyDay)) / 86_400_000) + 1;
}

export function bookSummary(titles: string[], quantity: number) {
  if (titles.length === 0) return "";
  return quantity > 1 ? `${titles[0]} 외 ${quantity - 1}권` : titles[0];
}

export function pickupMessage(template: string, v: PickupValues) {
  const deadline = v.readyAt ? pickupDeadline(v.readyAt, v.holdDays) : "";
  const values: Record<string, string> = {
    고객명: v.customerName,
    도서명: bookSummary(v.titles, v.quantity),
    권수: String(v.quantity),
    금액: formatWon(v.amount),
    서점명: v.storeName,
    영업시간: v.businessHours ?? "",
    보관마감일: deadline,
  };
  return template.replace(/\{([^{}]+)\}/g, (match, key: string) => values[key] ?? match);
}

export const restockMessage = (customerName: string, title: string, storeName: string) =>
  `${customerName}님, 기다리시던 「${title}」이(가) 들어왔어요. ${storeName}`;
