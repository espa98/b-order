import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isStoreOpenToMembers, parseStorePath } from "@/lib/store/paths";
import type { Database } from "./database.types";
import { publicSupabaseEnv } from "./env";

/** 세션 쿠키를 갱신하고, 백오피스 경로는 그 서점 멤버만 통과시킨다. */
export async function updateSession(request: NextRequest) {
  const { url, anonKey } = publicSupabaseEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getUser()가 토큰을 검증·갱신한다. 이 줄과 클라이언트 생성 사이에 코드를 넣지 않는다.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = parseStorePath(request.nextUrl.pathname);
  if (!path?.isBackoffice) return response;

  let allowed = false;
  if (user) {
    const { data } = await supabase.rpc("my_membership");
    const m = data?.[0];
    allowed = !!m && m.slug === path.slug.toLowerCase() && isStoreOpenToMembers(m.status);
  }
  if (allowed) return response;

  const redirect = NextResponse.redirect(new URL(`/s/${path.slug.toLowerCase()}`, request.url));
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}
