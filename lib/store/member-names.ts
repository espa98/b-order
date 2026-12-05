import "server-only";
import { cache } from "react";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

/**
 * 이력에 남은 처리자·담당자·작성자 이름. 해제된 직원도 포함한다.
 * 담당자 선택 목록처럼 "지금 고를 수 있는 사람"에는 listMembers(활성 멤버)를 쓴다.
 */
export const memberNames = cache(async (storeId: string) => {
  const supabase = await createClient();
  const rows = unwrap(await supabase.rpc("store_member_names", { p_store: storeId }));
  return new Map(rows.map((r) => [r.user_id, r.display_name]));
});
