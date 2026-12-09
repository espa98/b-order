// A-08 감사·오류 (F-ADM-08)
import Link from "next/link";
import { AUDIT_COLUMNS, PlatformAuditTable } from "@/components/admin/audit-table";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { formatDateTime, linkClass, Table } from "@/components/inventory/ui";
import { requireAdmin } from "@/lib/admin/guard";
import { SERVICE_LABELS } from "@/lib/admin/labels";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

const PAGE_SIZE = 50;
const SERVICES = ["yes24", "library", "ai", "payment"] as const;

export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireAdmin();
  const page = Math.max(Math.trunc(Number((await searchParams).page)) || 1, 1);
  const supabase = await createClient();
  const [audit, counts, recent] = await Promise.all([
    supabase.from("audit_logs").select(AUDIT_COLUMNS, { count: "exact" })
      .or("actor_is_admin.eq.true,action.eq.integrity_alert")
      .order("id", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    supabase.rpc("admin_error_counts", { p_days: 14 }).then(unwrap),
    supabase.from("external_errors").select("id, service, detail, created_at").order("id", { ascending: false }).limit(20).then(unwrap),
  ]);
  if (audit.error) throw new Error(`감사 이력 조회 실패: ${audit.error.message}`);
  const lastPage = Math.max(Math.ceil((audit.count ?? 0) / PAGE_SIZE), 1);
  const days = [...new Set(counts.map((c) => c.day))];
  const count = (day: string, service: string) => counts.find((c) => c.day === day && c.service === service)?.errors ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>감사·오류</PageTitle>

      <section aria-labelledby="errors" className="flex flex-col gap-2">
        <h2 id="errors" className="font-semibold">외부 서비스 오류 (최근 14일)</h2>
        {days.length === 0 ? <EmptyState message="최근 14일 동안 오류가 없어요" /> : (
          <Table label="일별 오류 건수" head={["날짜", ...SERVICES.map((s) => SERVICE_LABELS[s])]}>
            {days.map((day) => (
              <tr key={day}>
                <td>{day}</td>
                {SERVICES.map((s) => <td key={s}>{count(day, s)}</td>)}
              </tr>
            ))}
          </Table>
        )}
        {recent.length > 0 && (
          <Table label="최근 오류" head={["시각", "서비스", "오류"]}>
            {recent.map((e) => (
              <tr key={e.id}>
                <td>{formatDateTime(e.created_at)}</td>
                <td>{SERVICE_LABELS[e.service] ?? e.service}</td>
                <td>{e.detail}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      <section aria-labelledby="audit" className="flex flex-col gap-2">
        <h2 id="audit" className="font-semibold">플랫폼 감사 이력</h2>
        {audit.data.length === 0 ? <EmptyState message="아직 이력이 없어요" /> : <PlatformAuditTable logs={audit.data} withStore />}
        {lastPage > 1 && (
          <nav aria-label="페이지" className="flex items-center justify-center gap-4">
            {page > 1 && <Link href={`/admin/audit?page=${page - 1}`} className={linkClass}>이전</Link>}
            <span className="text-sm">{page} / {lastPage}</span>
            {page < lastPage && <Link href={`/admin/audit?page=${page + 1}`} className={linkClass}>다음</Link>}
          </nav>
        )}
      </section>
    </div>
  );
}
