import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth/safe-next";
import { createClient } from "@/lib/supabase/server";

/** 가입 인증 메일의 링크. 인증 후에는 초대 화면이나 서점 가입 화면으로만 돌려보낸다. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tokenHash = params.get("token_hash");
  let path: string | null = null;
  try {
    // next는 메일 템플릿의 RedirectTo(전체 주소)라 경로만 꺼내 쓴다
    path = safeNext(new URL(params.get("next") ?? "", request.url).pathname);
  } catch {}
  const next = path === "/signup" || path?.startsWith("/invite/") ? path : null;

  if (tokenHash) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next ?? "/no-store", request.url));
  }
  return NextResponse.redirect(new URL("/login?confirm=failed", request.url));
}
