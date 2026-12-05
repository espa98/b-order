// A-01 서점 목록 (F-ADM-01)
import { Plus } from "lucide-react";
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { Field, formatDay, linkClass, selectClass, Table } from "@/components/inventory/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/admin/guard";
import { STORE_STATUS_LABELS } from "@/lib/admin/labels";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

type Search = { q?: string; status?: string; plan?: string };

export default async function AdminStoresPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin();
  const { q = "", status = "", plan = "" } = await searchParams;
  const supabase = await createClient();
  const [stores, plans, supported] = await Promise.all([
    supabase.rpc("admin_store_list").then(unwrap),
    supabase.from("plans").select("id, name").order("id").then(unwrap),
    // 지원 접근을 허용 중인 서점에만 [열람] (F-ADM-07)
    supabase.from("stores").select("id").gt("support_access_until", new Date().toISOString()).then(unwrap),
  ]);
  const open = new Set(supported.map((s) => s.id));
  const needle = String(q).trim().toLowerCase();
  const rows = stores.filter((s) =>
    (!needle || s.name.toLowerCase().includes(needle) || s.slug.includes(needle))
    && (!status || s.status === status)
    && (!plan || s.plan_id === plan));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTitle>서점 목록</PageTitle>
        <Button asChild className="min-h-11"><Link href="/admin/stores/new"><Plus aria-hidden />파일럿 서점 생성</Link></Button>
      </div>
      <form action="/admin/stores" className="grid items-end gap-2 sm:grid-cols-4">
        <Field label="이름·슬러그" htmlFor="s-q"><Input key={q} id="s-q" name="q" defaultValue={q} /></Field>
        <Field label="상태" htmlFor="s-status">
          <select key={status} id="s-status" name="status" defaultValue={status} className={selectClass}>
            <option value="">전체</option>
            {Object.entries(STORE_STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <Field label="요금제" htmlFor="s-plan">
          <select key={plan} id="s-plan" name="plan" defaultValue={plan} className={selectClass}>
            <option value="">전체</option>
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Button type="submit" variant="outline" className="min-h-11">조회</Button>
      </form>

      {rows.length === 0 ? (
        <EmptyState message={needle || status || plan ? "조건에 맞는 서점이 없어요" : "아직 서점이 없어요"} />
      ) : (
        <Table label="서점 목록" head={["이름", "슬러그", "상태", "요금제", "가입일", "최근 활동", "계정 수", "지원 접근"]}>
          {rows.map((s) => (
            <tr key={s.id}>
              <td><Link href={`/admin/stores/${s.id}`} className={linkClass}>{s.name}</Link></td>
              <td>{s.slug}</td>
              <td>{STORE_STATUS_LABELS[s.status]}</td>
              <td>{s.plan_name}</td>
              <td>{formatDay(s.created_at)}</td>
              <td>{s.last_activity_at ? formatDay(s.last_activity_at) : "-"}</td>
              <td>{s.member_count}</td>
              <td>{open.has(s.id) ? <Link href={`/admin/support/${s.id}`} prefetch={false} className={linkClass}>열람</Link> : "-"}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
