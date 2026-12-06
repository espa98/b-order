import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export type Invitation =
  | { state: "not_found" }
  | { state: "pending" | "used" | "expired"; email: string; storeName: string; role: "owner" | "staff" };

/**
 * 비로그인 상태의 초대 화면용 조회. 초대 가입 라우트라서 service role을 쓴다(AGENTS.md 규칙 3의 허용 목록).
 * 토큰을 아는 사람에게 그 초대 한 건의 서점 이름·이메일·상태만 돌려준다.
 */
export async function findInvitation(token: string): Promise<Invitation> {
  const { data, error } = await createAdminClient()
    .from("invitations")
    .select("email, role, expires_at, accepted_at, canceled_at, stores(name)")
    .eq("token_hash", createHash("sha256").update(token).digest("hex"))
    .maybeSingle();
  if (error) throw new Error(`초대 조회 실패: ${error.message}`);
  if (!data || data.canceled_at || !data.stores) return { state: "not_found" };
  const state = data.accepted_at ? "used" : new Date(data.expires_at) <= new Date() ? "expired" : "pending";
  return { state, email: String(data.email), storeName: data.stores.name, role: data.role };
}
