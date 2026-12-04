// 목 순위가 개발 DB의 ranking_cache에 남지 않게 테스트 전후로 비운다. 로컬 DB에서만 지운다.
export default async function clearRankingCache() {
  process.loadEnvFile(".env.local"); // Node 20.12+
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
    throw new Error("E2E는 로컬 Supabase에서만 실행합니다.");
  }
  const response = await fetch(`${url}/rest/v1/ranking_cache?kind=not.is.null`, {
    method: "DELETE",
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!response.ok) throw new Error(`ranking_cache 비우기 실패: ${response.status}`);
}
