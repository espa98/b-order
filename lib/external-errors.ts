// 외부 서비스 오류를 A-08에 남길 때의 코드. 검색어·질문·응답 본문이 섞일 수 있는 원문은 버리고 아는 모양만 남긴다.
export function errorCode(error: unknown) {
  const detail = String((error as { detail?: unknown })?.detail ?? (error as Error)?.message ?? "");
  const path = /^\/[A-Za-z/]+/.exec(detail)?.[0];
  const code =
    /^\/[A-Za-z/]+ (\d{3}(?: [A-Z][A-Z0-9_]*)?)\s*$/.exec(detail)?.[1] ??
    /^HTTP \d{3}$/.exec(detail)?.[0] ??
    /^응답 없음(?: [A-Z_]+)?/.exec(detail)?.[0] ??
    (/API_KEY/.test(detail) ? "API 키 없음"
      : /timeout|timed out|abort/i.test(detail) ? "시간 초과"
      : /fetch failed|ECONN|ENOTFOUND|network/i.test(detail) ? "연결 실패"
      : "응답 형식 오류");
  return [path, code].filter(Boolean).join(" ").slice(0, 200);
}
