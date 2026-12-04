// 콘텐츠 초안 생성 (N-02). 대표·직원만. 한 번 생성이 AI 1회.
import { NextResponse, type NextRequest } from "next/server";
import { draftContent } from "@/lib/ai/content";
import { E_AI_CONTENT, quotaFailure, type AiFailure } from "@/lib/ai/quota";
import { currentUser, generateJson, recordAiUsage } from "@/lib/ai/server";
import { draftRequestSchema } from "@/lib/contents/labels";
import { getStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

export type DraftResponse = { ok: true; drafts: string[] } | AiFailure;

const reply = (body: DraftResponse, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: NextRequest) {
  const parsed = draftRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ ok: false, kind: "input", message: parsed.error.issues[0].message });
  const { slug, bookId, channel, audience, tone, memo } = parsed.data;

  const member = await getStoreContext(slug);
  if (!member) return reply({ ok: false, kind: "input", message: "로그인이 필요합니다." }, 401);
  if (!member.writable) return reply({ ok: false, kind: "input", message: "읽기 전용 상태라 저장할 수 없어요." }, 403);

  const supabase = await createClient();
  const { data: book } = await supabase
    .from("books").select("title, author, variant_label, tags").eq("store_id", member.store.id).eq("id", bookId).maybeSingle();
  if (!book) return reply({ ok: false, kind: "input", message: "찾을 수 없는 항목입니다." }, 404);

  const quota = await recordAiUsage(member.store.slug, "content", { userId: await currentUser() }, `${channel} ${book.title}`);
  if (!quota.allowed) return reply(quotaFailure(quota));

  try {
    const drafts = await draftContent(
      {
        channel,
        storeName: member.store.name,
        title: book.title,
        author: book.author ?? "",
        variantLabel: book.variant_label ?? "",
        tags: book.tags,
        audience,
        tone,
        memo,
      },
      generateJson(),
    );
    return reply({ ok: true, drafts });
  } catch (error) {
    console.error("콘텐츠 초안 생성 실패", error);
    return reply({ ok: false, kind: "ai", message: E_AI_CONTENT });
  }
}
