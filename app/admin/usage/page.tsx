// A-04 사용량 (F-ADM-03): 한도에 가까운 서점부터
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { linkClass, Table } from "@/components/inventory/ui";
import { requireAdmin } from "@/lib/admin/guard";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

const n = (value: number) => value.toLocaleString("ko-KR");

export default async function AdminUsagePage() {
  await requireAdmin();
  const supabase = await createClient();
  const [rows, total] = await Promise.all([
    supabase.rpc("admin_usage").then(unwrap),
    supabase.rpc("admin_platform_usage").then(unwrap),
  ]);
  const totals = total as { ai_public: number; ai_member: number; ai_admin: number; yes24: number };
  const cards = [
    ["AI 전체", totals.ai_public + totals.ai_member + totals.ai_admin],
    ["AI 방문자", totals.ai_public],
    ["AI 멤버", totals.ai_member],
    ["AI 슈퍼유저", totals.ai_admin],
    ["예스24 호출", totals.yes24],
  ] as const;

  return (
    <div className="flex flex-col gap-3">
      <PageTitle>사용량 (이번 달)</PageTitle>
      <ul aria-label="플랫폼 합계" className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {cards.map(([label, value]) => (
          <li key={label} className="flex flex-col gap-1 rounded-xl border p-3">
            <span className="text-sm text-muted-foreground">{label}</span>
            <strong className="text-2xl break-words">{n(value)}</strong>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">예스24 공용 키의 한도는 하루 20,000건이에요. 슈퍼유저의 AI 사용은 서점 한도에 넣지 않아요.</p>

      {rows.length === 0 ? <EmptyState message="아직 서점이 없어요" /> : (
        <Table label="서점별 사용량" head={["서점", "요금제", "주문", "도서", "계정", "AI 방문자", "AI 멤버", "AI 한도", "예스24", "한도 대비"]}>
          {rows.map((r) => (
            <tr key={r.store_id}>
              <td><Link href={`/admin/stores/${r.store_id}`} className={linkClass}>{r.name}</Link></td>
              <td>{r.plan_name}</td>
              <td>{n(r.month_orders)}</td>
              <td>{n(r.books)} / {r.max_books === null ? "무제한" : n(r.max_books)}</td>
              <td>{n(r.members)} / {n(r.max_members)}</td>
              <td>{n(r.ai_public)}</td>
              <td>{n(r.ai_member)}</td>
              <td>{n(r.max_ai)}</td>
              <td>{n(r.yes24)}</td>
              {/* 80%부터 강조 (F-PLAN-01) */}
              <td className={r.usage_ratio >= 0.8 ? "font-semibold text-destructive" : ""}>
                {Math.round(r.usage_ratio * 100)}%{r.usage_ratio >= 0.8 && " 근접"}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
