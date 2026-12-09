// 인기대출 조건: 지역·연령. 코드는 정보나루 loanItemSrch의 region·age 값이다.
// 목록에 없는 값은 조건 없음으로 본다: 임의 값으로 호출·캐시가 늘지 않게 하고, 정보나루가 모르는 age 값을 조용히 무시하는 일도 막는다.
export const LOAN_REGIONS: readonly (readonly [code: string, name: string])[] = [
  ["11", "서울"], ["21", "부산"], ["22", "대구"], ["23", "인천"], ["24", "광주"], ["25", "대전"], ["26", "울산"], ["29", "세종"],
  ["31", "경기"], ["32", "강원"], ["33", "충북"], ["34", "충남"], ["35", "전북"], ["36", "전남"], ["37", "경북"], ["38", "경남"], ["39", "제주"],
];

export const LOAN_AGES: readonly (readonly [code: string, label: string])[] = [
  ["0", "영유아(0~5세)"], ["6", "유아(6~7세)"], ["8", "초등(8~13세)"], ["14", "청소년(14~19세)"],
  ["20", "20대"], ["30", "30대"], ["40", "40대"], ["50", "50대"], ["60", "60대 이상"],
];

/** 빈 문자열은 전체 */
export type LoanFilter = { region: string; age: string };

const first = (value: unknown) => (Array.isArray(value) ? value[0] : value);

export function parseLoanFilter(region: unknown, age: unknown): LoanFilter {
  const r = String(first(region) ?? "");
  const a = String(first(age) ?? "");
  return {
    region: LOAN_REGIONS.some(([code]) => code === r) ? r : "",
    age: LOAN_AGES.some(([code]) => code === a) ? a : "",
  };
}

export const isFiltered = (filter: LoanFilter) => !!(filter.region || filter.age);

/** ranking_cache의 category 값. 조건마다 한 행 */
export const loanFilterKey = (filter: LoanFilter) =>
  isFiltered(filter) ? [filter.region && `r${filter.region}`, filter.age && `a${filter.age}`].filter(Boolean).join("-") : "all";

/** 집계 기준 문구에 쓰는 조건 이름: "전국", "서울 · 20대" */
export function loanFilterLabel(filter: LoanFilter) {
  const region = LOAN_REGIONS.find(([code]) => code === filter.region)?.[1];
  const age = LOAN_AGES.find(([code]) => code === filter.age)?.[1];
  return [region ?? "전국", age].filter(Boolean).join(" · ");
}
