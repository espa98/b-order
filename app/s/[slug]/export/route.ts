// 전체 데이터 내보내기(ZIP). 대표만, 해지 후 보관 기간에도 받을 수 있다.
// 백오피스 경로(/settings/…) 밖에 둔다: 해지한 서점의 멤버는 미들웨어가 백오피스에서 돌려보낸다. 대표 확인은 이 라우트와 DB 함수가 한다.
import { zipSync, strToU8 } from "fflate";
import { EXPORT_FILES, toCsv, type ExportKind } from "@/lib/billing/export-csv";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug.toLowerCase();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response("로그인이 필요합니다.", { status: 401 });
  const { data: membership } = await supabase.rpc("my_membership");
  const mine = membership?.[0];
  if (!mine || mine.slug !== slug || mine.role !== "owner") return new Response("이 작업은 대표만 할 수 있어요.", { status: 403 });

  const files: Record<string, Uint8Array> = {};
  for (const kind of Object.keys(EXPORT_FILES) as ExportKind[]) {
    const { data, error } = await supabase.rpc("export_store_dataset_all", { p_store: mine.store_id, p_kind: kind });
    if (error) return new Response("내보내지 못했어요. 잠시 후 다시 시도해 주세요.", { status: error.code === "42501" ? 403 : 500 });
    files[EXPORT_FILES[kind].file] = strToU8(toCsv(kind, (data ?? []) as Record<string, unknown>[]));
  }
  // 기록은 내려받을 자료를 모두 만든 뒤에 남긴다
  await supabase.rpc("log_store_export", { p_store: mine.store_id });

  const day = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
  return new Response(Buffer.from(zipSync(files)), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="b-order-${slug}-${day}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
