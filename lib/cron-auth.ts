import { timingSafeEqual } from "node:crypto";

/** Vercel 크론이 CRON_SECRET을 Bearer로 보낸다. 비밀값이 없거나 짧으면 항상 거절한다. */
export function cronAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
