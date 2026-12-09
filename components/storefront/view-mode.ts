// 검색 결과·순위·AI 검색 결과의 보기 방식: 목록(기본) 또는 카드. 주소(?view=)가 우선이고, 없으면 쿠키, 그것도 없으면 목록.
export type View = "list" | "card";
export const VIEW_COOKIE = "book-view";
export const parseView = (value: unknown): View | undefined => {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "card" ? "card" : v === "list" ? "list" : undefined;
};
