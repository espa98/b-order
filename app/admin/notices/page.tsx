// A-06 공지 (F-ADM-05)
import { DeleteNoticeButton, NoticeForm } from "@/components/admin/forms";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { formatDateTime } from "@/components/inventory/ui";
import { requireAdmin } from "@/lib/admin/guard";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

export default async function AdminNoticesPage() {
  await requireAdmin();
  const supabase = await createClient();
  const notices = await supabase.from("notices").select("id, title, body, starts_at, ends_at")
    .order("starts_at", { ascending: false }).limit(100).then(unwrap);
  const now = new Date();
  const state = (starts: string, ends: string | null) =>
    new Date(starts) > now ? "예정" : ends && new Date(ends) <= now ? "종료" : "노출 중";

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>공지</PageTitle>
      <NoticeForm />
      {notices.length === 0 ? <EmptyState message="아직 공지가 없어요" /> : (
        <ul aria-label="공지 목록" className="flex flex-col gap-2">
          {notices.map((notice) => (
            <li key={notice.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border p-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold break-words">[{state(notice.starts_at, notice.ends_at)}] {notice.title}</p>
                <p className="text-sm break-words whitespace-pre-line">{notice.body}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(notice.starts_at)} ~ {notice.ends_at ? formatDateTime(notice.ends_at) : "계속"}
                </p>
              </div>
              <DeleteNoticeButton id={notice.id} title={notice.title} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
