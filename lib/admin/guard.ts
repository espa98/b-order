import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/** /admin의 레이아웃·페이지 공통 진입 검사(FR-T05). 데이터 권한은 DB 함수와 RLS가 따로 검사한다. */
export const requireAdmin = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (!isAdmin) redirect("/");
  return { userId: user.id, email: user.email ?? "" };
});
