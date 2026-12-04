/**
 * O-01 목록과 랜딩 "내 주문 현황"이 함께 쓰는 조건. 카드 숫자와 목록 건수가 같아야 한다 (F-LAND-07).
 */
export type OrderFilter = {
  from?: string;
  to?: string;
  channel?: string;
  /** "mine"(내가 등록했거나 담당) | "me"(담당) | 담당자 id */
  assignee?: string;
  overdue?: string;
};

const isDay = (v: string | undefined): v is string => /^\d{4}-\d{2}-\d{2}$/.test(v ?? "");
const CHANNELS = ["phone", "dm", "visit", "other"];

// supabase 필터 빌더의 필요한 메서드만
type Filterable<T> = {
  gte(column: string, value: string): T;
  lte(column: string, value: string): T;
  eq(column: string, value: string | boolean): T;
  or(filters: string): T;
};

export function applyOrderFilter<T extends Filterable<T>>(request: T, filter: OrderFilter, myId: string): T {
  const { from, to, channel = "", assignee = "", overdue } = filter;
  if (isDay(from)) request = request.gte("created_at", `${from}T00:00:00+09:00`);
  if (isDay(to)) request = request.lte("created_at", `${to}T23:59:59.999+09:00`);
  if (CHANNELS.includes(channel)) request = request.eq("channel", channel);
  if (assignee === "mine") request = request.or(`created_by.eq.${myId},assignee_id.eq.${myId}`);
  else if (assignee === "me") request = request.eq("assignee_id", myId);
  else if (/^[0-9a-f-]{36}$/i.test(assignee)) request = request.eq("assignee_id", assignee);
  if (overdue === "1") request = request.eq("is_overdue", true);
  return request;
}
