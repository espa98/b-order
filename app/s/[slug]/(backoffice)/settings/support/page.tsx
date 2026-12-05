// E-06 지원 접근 (대표, F-STORE-06, UF-17)
import { PageTitle } from "@/components/backoffice/pages";
import { formatDateTime, Table } from "@/components/inventory/ui";
import { Remaining } from "@/components/support/remaining";
import { SupportToggle } from "@/components/support/toggle";
import { E_PERM } from "@/lib/errors";
import { unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

export default async function SupportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { store, role } = await requireStoreContext((await params).slug);
  if (role !== "owner") return <p role="alert">{E_PERM}</p>;
  const supabase = await createClient();
  const [row, views] = await Promise.all([
    supabase.from("stores").select("support_access_until").eq("id", store.id).single().then(unwrap),
    supabase.from("audit_logs").select("id, created_at, detail").eq("store_id", store.id).eq("action", "support_view")
      .order("id", { ascending: false }).limit(100).then(unwrap),
  ]);
  const until = row.support_access_until;
  const on = !!until && new Date(until) > new Date();

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <PageTitle>지원 접근</PageTitle>
      <p className="text-sm break-keep">
        켜면 72시간 동안 B-ORDER 운영자가 서점의 주문·고객·도서를 읽을 수 있어요. 수정은 할 수 없고, 본 화면은 아래에 기록됩니다.
      </p>
      <SupportToggle slug={store.slug} on={on} />
      {on
        ? <p role="status" className="text-sm">허용 중 · 남은 시간 <Remaining until={until} /> ({formatDateTime(until)}까지)</p>
        : <p role="status" className="text-sm text-muted-foreground">지금은 허용하지 않아요.</p>}

      <section aria-labelledby="views" className="flex flex-col gap-2">
        <h2 id="views" className="font-semibold">조회 기록</h2>
        {views.length === 0 ? <p className="text-sm text-muted-foreground">아직 조회한 기록이 없어요</p> : (
          <Table label="조회 기록" head={["시각", "누가", "본 화면"]}>
            {views.map((v) => (
              <tr key={v.id}>
                <td>{formatDateTime(v.created_at)}</td>
                <td>운영자(슈퍼유저)</td>
                <td>{(v.detail as { screen?: string }).screen}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </div>
  );
}
