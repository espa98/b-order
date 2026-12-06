// 매일 서울 02:00: 정기 결제 → 해지 90일 지난 서점 삭제. Vercel 크론이 CRON_SECRET을 Bearer로 보낸다.
// 상태 전환(체험 종료·유예 종료·해지)은 DB의 pg_cron(서울 04:00)이 한다.
import { timingSafeEqual } from "node:crypto";
import { chargeDueStores, purgeClosedStores } from "@/lib/billing/server";

export const runtime = "nodejs";
export const maxDuration = 300;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  const charged = await chargeDueStores(new URL(request.url).origin);
  const purged = await purgeClosedStores();
  return Response.json({ charged, purged });
}
