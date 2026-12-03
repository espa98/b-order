/** /s/{slug}/ 아래에서 그 서점 멤버만 들어가는 첫 경로 조각. 나머지(검색·도서 상세 등)는 공개. */
export const BACKOFFICE_SECTIONS = [
  "dashboard", "orders", "books", "receipts", "suppliers", "supplier-returns",
  "customers", "contents", "sales", "settings",
] as const;

export function parseStorePath(pathname: string) {
  const match = /^\/s\/([^/]+)(?:\/([^/]+))?/.exec(pathname);
  if (!match) return null;
  const [, slug, section] = match;
  return {
    slug,
    isBackoffice: (BACKOFFICE_SECTIONS as readonly string[]).includes(section ?? ""),
  };
}

/** 정지·해지 서점은 멤버도 백오피스에 들어갈 수 없다 (설계서 3장). */
export const isStoreOpenToMembers = (status: string) => status !== "suspended" && status !== "closed";

/** 설계서 3장: trial·active·past_due만 쓰기 가능 */
export const isStoreWritable = (status: string) => ["trial", "active", "past_due"].includes(status);
