// 순위: ranking_cache(6시간)를 먼저 보고, 없거나 만료면 갱신한다. 갱신에 실패하면 이전 캐시.
import type { RankingKind, Yes24Book } from "./types";

export const RANKING_TTL_MS = 6 * 60 * 60 * 1000;
/** 실시간은 금방 낡아서 짧게 둔다 */
export const REALTIME_TTL_MS = 10 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 60_000;

export type RankingPayload = { basis: string; books: Yes24Book[] };
export type CachedRanking = { payload: RankingPayload; fetchedAt: string; expiresAt: string };
export type RankingKey = { kind: "bestseller" | "steady" | "new"; period: "realtime" | "daily" | "monthly" | "none"; category: string };
export type RankingCache = {
  read(key: RankingKey): Promise<CachedRanking | null>;
  write(key: RankingKey, value: CachedRanking): Promise<void>;
};
export type Ranking = RankingPayload & { fetchedAt: string; stale: boolean };

export function rankingKey(kind: RankingKind, category: string): RankingKey {
  if (kind === "realtime" || kind === "daily" || kind === "monthly") return { kind: "bestseller", period: kind, category };
  return { kind, period: "none", category };
}

/** 서울 시간 기준 어제(yyyy-MM-dd). 일별·월별 집계 기준일로 쓴다. */
export function seoulYesterday(now: Date) {
  return new Date(now.getTime() + (9 - 24) * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function rankingBasis(kind: RankingKind, date: string) {
  const [year, month, day] = date.split("-").map(Number);
  if (kind === "realtime") return "실시간 판매";
  if (kind === "daily") return `${year}년 ${month}월 ${day}일 일별 판매`;
  if (kind === "monthly") return `${year}년 ${month}월 월별 판매`;
  return kind === "steady" ? "스테디셀러" : "신간 (등록일순)";
}

export function createRankingLoader({ cache, now = () => new Date() }: { cache: RankingCache; now?: () => Date }) {
  const inFlight = new Map<string, Promise<Ranking | null>>();
  const failedAt = new Map<string, number>();

  async function load(
    kind: RankingKind,
    id: string,
    key: RankingKey,
    fetchBooks: (date: string) => Promise<Yes24Book[]>,
  ): Promise<Ranking | null> {
    const cached = await cache.read(key).catch((error) => {
      console.error("순위 캐시 읽기 실패", error);
      return null;
    });
    const at = now();
    if (cached && Date.parse(cached.expiresAt) > at.getTime()) {
      return { ...cached.payload, fetchedAt: cached.fetchedAt, stale: false };
    }
    const previous = cached ? { ...cached.payload, fetchedAt: cached.fetchedAt, stale: true } : null;
    // 실패 직후에는 화면마다 다시 부르지 않는다
    if (at.getTime() - (failedAt.get(id) ?? -Infinity) < RETRY_AFTER_FAILURE_MS) return previous;

    try {
      const date = seoulYesterday(at);
      const books = await fetchBooks(date);
      // 빈 응답으로 이전 순위를 덮지 않는다
      if (books.length === 0 && previous?.books.length) throw new Error("순위 응답이 비어 있습니다.");
      const payload = { basis: rankingBasis(kind, date), books };
      const fetchedAt = at.toISOString();
      await cache
        .write(key, { payload, fetchedAt, expiresAt: new Date(at.getTime() + (kind === "realtime" ? REALTIME_TTL_MS : RANKING_TTL_MS)).toISOString() })
        .catch((error) => console.error("순위 캐시 저장 실패", error));
      failedAt.delete(id);
      return { ...payload, fetchedAt, stale: false };
    } catch (error) {
      console.error("순위 갱신 실패", error);
      failedAt.set(id, at.getTime());
      return previous;
    }
  }

  return (kind: RankingKind, category: string, fetchBooks: (date: string) => Promise<Yes24Book[]>) => {
    const key = rankingKey(kind, category);
    const id = `${key.kind}|${key.period}|${key.category}`;
    let pending = inFlight.get(id);
    if (!pending) {
      pending = load(kind, id, key, fetchBooks).finally(() => inFlight.delete(id));
      inFlight.set(id, pending);
    }
    return pending;
  };
}
