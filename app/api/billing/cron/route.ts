// 매일 서울 02:00: 정기 결제 → 해지 90일 지난 서점 삭제. Vercel 크론이 CRON_SECRET을 Bearer로 보낸다.
// 상태 전환(체험 종료·유예 종료·해지)은 DB의 pg_cron(서울 04:00)이 한다.
import { chargeDueStores, purgeClosedStores } from "@/lib/billing/server";
import { cronAuthorized } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!cronAuthorized(request)) return new Response("Unauthorized", { status: 401 });
  const charged = await chargeDueStores(new URL(request.url).origin);
  const purged = await purgeClosedStores();
  return Response.json({ charged, purged });
}
