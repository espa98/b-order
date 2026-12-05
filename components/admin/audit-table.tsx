import "server-only";
import { formatDateTime, Table } from "@/components/inventory/ui";
import { describePlatformAudit } from "@/lib/admin/audit";
import { createClient } from "@/lib/supabase/server";

type Log = { id: number; created_at: string; actor_id: string | null; store_id: string | null; action: string; detail: unknown };

export const AUDIT_COLUMNS = "id, created_at, actor_id, store_id, action, detail";

/** 플랫폼 감사 기록 표. withStore면 서점 이름 열을 넣는다. */
export async function PlatformAuditTable({ logs, withStore = false }: { logs: Log[]; withStore?: boolean }) {
  const supabase = await createClient();
  const replaced = logs.flatMap((l) => {
    const d = l.detail as { from_user_id?: string; to_user_id?: string } | null;
    return [d?.from_user_id, d?.to_user_id];
  });
  const userIds = [...new Set([...logs.map((l) => l.actor_id), ...replaced].filter((v): v is string => !!v))];
  const storeIds = [...new Set(logs.map((l) => l.store_id).filter((v): v is string => !!v))];
  const [users, stores] = await Promise.all([
    userIds.length ? supabase.from("profiles").select("id, display_name").in("id", userIds).then((r) => r.data ?? []) : [],
    withStore && storeIds.length ? supabase.from("stores").select("id, name").in("id", storeIds).then((r) => r.data ?? []) : [],
  ]);
  const userName = new Map(users.map((u) => [u.id, u.display_name]));
  const storeName = new Map(stores.map((s) => [s.id, s.name]));

  return (
    <Table label="플랫폼 감사 이력" head={["시각", "처리자", "작업", ...(withStore ? ["서점"] : []), "내용"]}>
      {logs.map((log) => {
        const row = describePlatformAudit(log, (id) => userName.get(id) ?? "-");
        return (
          <tr key={log.id} className="align-top">
            <td>{formatDateTime(log.created_at)}</td>
            <td>{log.actor_id ? userName.get(log.actor_id) ?? "-" : "시스템"}</td>
            <td>{row.label}</td>
            {withStore && <td>{log.store_id ? storeName.get(log.store_id) ?? "-" : "-"}</td>}
            <td className="min-w-64 break-words whitespace-normal">{row.change}</td>
          </tr>
        );
      })}
    </Table>
  );
}
