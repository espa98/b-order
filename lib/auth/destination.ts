import "server-only";
import type { createClient } from "@/lib/supabase/server";

/** UF-03: 슈퍼유저 → /admin/stores(A-01), 소속 서점 → /s/{slug}, 없음 → /no-store */
export async function destinationAfterLogin(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  // /admin을 거치면 서버 액션의 redirect가 두 번 이어져 빈 화면이 되는 일이 있다
  if (isAdmin) return "/admin/stores";
  const { data, error } = await supabase.rpc("my_membership");
  if (error) throw new Error(`소속 확인 실패: ${error.message}`);
  return data?.[0] ? `/s/${data[0].slug}` : "/no-store";
}
