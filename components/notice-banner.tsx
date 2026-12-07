import "server-only";
import { createClient } from "@/lib/supabase/server";

/** 슈퍼유저 공지(F-ADM-05). 노출 기간인 것만, 백오피스와 랜딩(멤버)에서 쓴다. 방문자 화면에는 넣지 않는다. */
export async function NoticeBanner() {
  const supabase = await createClient();
  const now = new Date().toISOString();
  const { data, error } = await supabase.from("notices").select("id, title, body")
    .lte("starts_at", now).or(`ends_at.is.null,ends_at.gt."${now}"`)
    .order("starts_at", { ascending: false });
  // 공지를 못 읽어도 화면은 그대로 쓴다
  if (error) console.error("공지 조회 실패", error.message);
  if (!data?.length) return null;
  return (
    <section aria-label="공지" className="flex flex-col gap-1 bg-notice px-4 py-2 text-sm text-notice-foreground">
      {data.map((notice) => (
        <p key={notice.id} className="break-words whitespace-pre-line">
          <strong>{notice.title}</strong> {notice.body}
        </p>
      ))}
    </section>
  );
}
