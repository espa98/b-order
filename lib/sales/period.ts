// R-01 기간 선택. 날짜는 모두 서울 달력의 yyyy-MM-dd 문자열이고 양끝을 포함한다.
export const PERIODS = { today: "오늘", week: "이번 주", month: "이번 달", last_month: "지난달", custom: "직접 선택" } as const;
export type Period = keyof typeof PERIODS;
export type Range = { period: Period; from: string; to: string; unit: "day" | "month" };

const parse = (day: string) => new Date(`${day}T00:00:00Z`);
const format = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (day: string, n: number) => format(new Date(parse(day).getTime() + n * 86_400_000));
const isDay = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(parse(v).getTime()) && format(parse(v)) === v;

/** 두 달이 넘으면 월 막대 */
const unitOf = (from: string, to: string) => ((parse(to).getTime() - parse(from).getTime()) / 86_400_000 > 62 ? "month" : "day");

export function periodRange(search: { period?: string; from?: string; to?: string }, today: string): Range {
  const period: Period = search.period && search.period in PERIODS ? (search.period as Period) : "month";
  const monthStart = `${today.slice(0, 7)}-01`;
  let from = monthStart;
  let to = today;
  if (period === "today") from = today;
  // 주는 월요일부터
  else if (period === "week") from = addDays(today, -((parse(today).getUTCDay() + 6) % 7));
  else if (period === "last_month") {
    to = addDays(monthStart, -1);
    from = `${to.slice(0, 7)}-01`;
  } else if (period === "custom") {
    to = isDay(search.to) ? search.to : today;
    from = isDay(search.from) ? search.from : `${to.slice(0, 7)}-01`;
    if (from > to) [from, to] = [to, from];
    // DB가 일 단위 계산을 10년까지만 한다
    const earliest = addDays(to, -3660);
    if (from < earliest) from = earliest;
  }
  return { period, from, to, unit: unitOf(from, to) };
}
