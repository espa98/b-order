/**
 * 서버 인스턴스 메모리에만 두는 만료 캐시. 같은 키의 동시 요청은 한 번만 실행하고, 실패는 남기지 않는다.
 * ponytail: 인스턴스마다 따로다. 호출량이 문제가 되면 공용 저장소(KV)로 옮긴다.
 */
export function createMemo<T>(ttlMs: number, maxEntries = 500, now = Date.now) {
  const entries = new Map<string, { expiresAt: number; value: Promise<T> }>();
  /** 살아 있는 항목만 돌려주고, 새로 부르지 않는다 */
  const peek = (key: string) => {
    const hit = entries.get(key);
    return hit && hit.expiresAt > now() ? hit.value : undefined;
  };
  const memo = (key: string, load: () => Promise<T>): Promise<T> => {
    const hit = peek(key);
    if (hit) return hit;
    entries.delete(key);
    if (entries.size >= maxEntries) entries.delete(entries.keys().next().value!);
    const value = load();
    entries.set(key, { expiresAt: now() + ttlMs, value });
    value.catch(() => entries.delete(key));
    return value;
  };
  return Object.assign(memo, { peek });
}
