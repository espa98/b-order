import "server-only";

// service role 클라이언트. RLS를 건너뛴다.
// import 허용: 웹훅·크론·가입 라우트, lib/ai/server.ts, lib/yes24/server.ts, lib/data4library/server.ts, lib/billing/server.ts, 초대 화면 조회(app/invite/[token]/lookup.ts)뿐.
// 목록은 AGENTS.md 규칙 3이 기준이다. 바꿀 때는 둘을 함께 고친다.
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
