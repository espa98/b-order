import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export function middleware(request: NextRequest) {
  return updateSession(request);
}

// "/"는 Supabase 설정 없이도 열려야 하므로 제외한다.
export const config = {
  matcher: ["/s/:path*", "/admin/:path*", "/no-store", "/login", "/signup", "/invite/:path*", "/reset-password"],
};
