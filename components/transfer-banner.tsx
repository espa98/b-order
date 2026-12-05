// 받는 직원의 L-01·B-01 상단 배너 (UF-15). 받은 요청이 없으면 아무것도 그리지 않는다.
import { TransferRespond } from "@/components/transfer-respond";
import { currentUserId } from "@/lib/orders/queries";
import type { StoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

export async function TransferBanner({ context }: { context: StoreContext }) {
  if (context.role !== "staff" || !context.writable) return null;
  const supabase = await createClient();
  const { data: transfer, error } = await supabase
    .from("ownership_transfers")
    .select("id, from_user_id")
    .eq("store_id", context.store.id).eq("to_user_id", await currentUserId()).eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw new Error(`양도 요청 조회 실패: ${error.message}`);
  if (!transfer) return null;
  const { data: from } = await supabase.from("profiles").select("display_name").eq("id", transfer.from_user_id).maybeSingle();

  return <TransferRespond slug={context.store.slug} transferId={transfer.id} fromName={from?.display_name ?? ""} />;
}
