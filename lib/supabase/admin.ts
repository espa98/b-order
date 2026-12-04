import "server-only";

// service role 클라이언트. RLS를 건너뛴다.
// import 허용: 웹훅·크론·가입·AI 사용량 판정·기록 라우트, AI 라우트의 플랫폼 설정 읽기, 예스24 캐시·사용량(lib/yes24/server.ts)뿐 (AGENTS.md 규칙 3).
// 사용자 세션(쿠키)과 섞이면 안 되므로 @supabase/ssr이 아니라 supabase-js를 쓴다.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { publicSupabaseEnv, requireEnv } from "./env";

export function createAdminClient() {
  const { url } = publicSupabaseEnv();
  const serviceRoleKey = requireEnv(
    "SUPABASE_SERVICE_ROLE_KEY",
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );

  return createClient<Database>(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
