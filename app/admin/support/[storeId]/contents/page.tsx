// A-09 콘텐츠 (N-01)
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { formatDay } from "@/components/inventory/ui";
import { SupportDenied } from "@/components/support/denied";
import { openSupport } from "@/lib/admin/support";
import { CHANNELS } from "@/lib/contents/labels";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

export default async function SupportContentsPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  if (!(await openSupport(storeId, "콘텐츠"))) return <SupportDenied />;
  const supabase = await createClient();
  const contents = await supabase.from("contents").select("id, channel, body, updated_at, books(title)")
    .eq("store_id", storeId).order("updated_at", { ascending: false }).limit(50).then(unwrap);
  return (
    <div className="flex flex-col gap-3">
      <PageTitle>콘텐츠</PageTitle>
      {contents.length === 0 ? <EmptyState message="콘텐츠가 없어요" /> : (
        <ul aria-label="콘텐츠 목록" className="flex flex-col gap-2">
          {contents.map((c) => (
            <li key={c.id} className="rounded-xl border p-3 text-sm">
              <p className="font-semibold">{CHANNELS[c.channel].label} · {c.books?.title} · {formatDay(c.updated_at)}</p>
              <p className="break-words whitespace-pre-line">{c.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
