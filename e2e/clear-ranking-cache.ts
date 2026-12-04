// 목 순위가 개발 DB의 ranking_cache에 남지 않게 테스트 전후로 비운다. 로컬 DB에서만 지운다.
export default async function clearRankingCache() {
  process.loadEnvFile(".env.local"); // Node 20.12+
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
    throw new Error("E2E는 로컬 Supabase에서만 실행합니다.");
  }
  // 순위 캐시와, 반복 실행으로 방문자 하루 한도에 걸리지 않게 AI 기록도 비운다
  for (const path of ["ranking_cache?kind=not.is.null", "ai_usage?id=not.is.null"]) {
    const response = await fetch(`${url}/rest/v1/${path}`, {
      method: "DELETE",
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (!response.ok) throw new Error(`${path} 비우기 실패: ${response.status}`);
  }
}
