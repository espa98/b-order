import { headers } from "next/headers";
import { createRateLimiter } from "@/lib/yes24/rate-limit";

// 소장 도서관 검색은 공용 키 한도(1일 30,000건)를 쓰므로 IP별로 분당 30회까지만 받는다. 막히면 남은 초를 돌려준다.
const limit = createRateLimiter(30);

export async function libraryRateLimit() {
  const h = await headers();
  return limit(h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown");
}
