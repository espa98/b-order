/**
 * 1분 창 요청 제한. 통과하면 0, 막히면 다시 가능할 때까지 남은 초.
 * ponytail: 인스턴스 메모리라 서버가 여러 대면 한도가 그만큼 늘어난다. 정확해야 하면 DB·KV로 옮긴다.
 */
export function createRateLimiter(limit: number, windowMs = 60_000, now = Date.now) {
  const hits = new Map<string, number[]>();
  return (key: string): number => {
    const at = now();
    if (hits.size > 10_000) hits.clear();
    const recent = (hits.get(key) ?? []).filter((t) => at - t < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return Math.ceil((recent[0] + windowMs - at) / 1000);
    }
    hits.set(key, [...recent, at]);
    return 0;
  };
}
