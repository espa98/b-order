// 매일 서울 02:30: 도서관 인기대출 순위(전국·지역별·연령별)를 미리 받아 공용 캐시에 둔다. Vercel 크론이 CRON_SECRET을 Bearer로 보낸다.
import { cronAuthorized } from "@/lib/cron-auth";
import { warmLoanRankings } from "@/lib/data4library/server";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!cronAuthorized(request)) return new Response("Unauthorized", { status: 401 });
  return Response.json(await warmLoanRankings());
}
