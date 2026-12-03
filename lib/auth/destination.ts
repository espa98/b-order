import "server-only";
import type { createClient } from "@/lib/supabase/server";

/** UF-03: 슈퍼유저 → /admin, 소속 서점 → /s/{slug}, 없음 → /no-store */
export async function destinationAfterLogin(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (isAdmin) return "/admin";
  const { data, error } = await supabase.rpc("my_membership");
  if (error) throw new Error(`소속 확인 실패: ${error.message}`);
  return data?.[0] ? `/s/${data[0].slug}` : "/no-store";
}
