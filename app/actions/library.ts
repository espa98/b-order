"use server";

// 도서관 한 곳의 대출 가능 여부 조회(소장 도서관 목록의 [대출 가능 확인]). 읽기 전용이고 서점 데이터는 쓰지 않는다.
import { checkLoanAvailability } from "@/lib/data4library/server";
import { libraryRateLimit } from "@/lib/data4library/rate";
import { eRate } from "@/lib/messages";

export type AvailabilityResult = { ok: true; hasBook: boolean; loanAvailable: boolean } | { ok: false; error: string };

export async function checkLibraryAvailability(slug: string, libCode: string, isbn13: string): Promise<AvailabilityResult> {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,60}$/i.test(slug) || !/^\d{1,12}$/.test(String(libCode)) || !/^\d{13}$/.test(String(isbn13))) {
    return { ok: false, error: "입력값을 확인해 주세요." };
  }
  const wait = await libraryRateLimit();
  if (wait) return { ok: false, error: eRate(wait) };
  try {
    const result = await checkLoanAvailability(slug, libCode, isbn13);
    return { ok: true, ...result };
  } catch {
    return { ok: false, error: "도서관 정보를 불러오지 못했어요." };
  }
}
