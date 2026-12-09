// 24시간 공용 캐시 로더(공통): 캐시가 신선하면 그대로, 없거나 만료면 갱신, 갱신에 실패하면 이전 캐시(stale).
// 같은 키의 동시 요청은 한 번만 갱신하고, 실패 직후에는 잠시 다시 부르지 않는다.
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 60_000;

export type Cached<T> = { payload: T; fetchedAt: string; expiresAt: string };
export type CacheStore<T> = {
  read(key: string): Promise<Cached<T> | null>;
  write(key: string, value: Cached<T>): Promise<void>;
};
export type Loaded<T> = T & { fetchedAt: string; stale: boolean };

export function createCachedLoader<T extends object>({
  cache,
  now = () => new Date(),
  ttlMs = CACHE_TTL_MS,
  isEmpty = () => false,
  label = "정보나루",
}: {
  cache: CacheStore<T>;
  now?: () => Date;
  ttlMs?: number;
  /** 비어 있는 응답으로 이전(비어 있지 않은) 캐시를 덮지 않게 한다 */
  isEmpty?: (value: T) => boolean;
  label?: string;
}) {
  const inFlight = new Map<string, Promise<Loaded<T> | null>>();
  const failedAt = new Map<string, number>();

  async function load(key: string, fetchValue: (at: Date) => Promise<T>, force: boolean): Promise<Loaded<T> | null> {
    const cached = await cache.read(key).catch((error) => {
      console.error(`${label} 캐시 읽기 실패`, error);
      return null;
    });
    const at = now();
    if (!force && cached && Date.parse(cached.expiresAt) > at.getTime()) return { ...cached.payload, fetchedAt: cached.fetchedAt, stale: false };
    const previous = cached ? { ...cached.payload, fetchedAt: cached.fetchedAt, stale: true } : null;
    if (!force && at.getTime() - (failedAt.get(key) ?? -Infinity) < RETRY_AFTER_FAILURE_MS) return previous;

    try {
      const payload = await fetchValue(at);
      if (isEmpty(payload) && cached && !isEmpty(cached.payload)) throw new Error("응답이 비어 있습니다.");
      const fetchedAt = at.toISOString();
      await cache
        .write(key, { payload, fetchedAt, expiresAt: new Date(at.getTime() + ttlMs).toISOString() })
        .catch((error) => console.error(`${label} 캐시 저장 실패`, error));
      failedAt.delete(key);
      return { ...payload, fetchedAt, stale: false };
    } catch (error) {
      console.error(`${label} 갱신 실패`, error);
      failedAt.set(key, at.getTime());
      return previous;
    }
  }

  /** force: 캐시가 신선해도 새로 받는다(크론이 미리 데워 둘 때). 실패하면 이전 값이 남는다. */
  return (key: string, fetchValue: (at: Date) => Promise<T>, force = false) => {
    let pending = inFlight.get(key);
    if (!pending) {
      pending = load(key, fetchValue, force).finally(() => inFlight.delete(key));
      inFlight.set(key, pending);
    }
    return pending;
  };
}
