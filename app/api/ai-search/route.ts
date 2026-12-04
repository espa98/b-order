// AI 도서 검색 (L-03). 방문자·멤버·슈퍼유저 모두 여기로 온다.
// 방문자 응답에는 VisitorBook만 담는다: 판매가·재고 필드가 아예 없다.
import { createHmac, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { AiSearchResponse } from "@/lib/ai/response";
import { E_AI_SEARCH, quotaFailure, type AiFailure } from "@/lib/ai/quota";
import { aiSearch, type AiSearchResult } from "@/lib/ai/search";
import { currentUser, generateJson, recordAiUsage, yes24DataToAi, type AiRequester } from "@/lib/ai/server";
import { verifyTurnstile } from "@/lib/ai/turnstile";
import { storeBookRepo } from "@/lib/books/store-repo";
import { toVisitorBook, withStoreBooks } from "@/lib/books/view";
import { getStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";
import { createMemo } from "@/lib/yes24/memo";
import { yes24Search } from "@/lib/yes24/server";

export const maxDuration = 60;

const SESSION_COOKIE = "bo_ai_session";
const bodySchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{2,29}$/),
  question: z.string().trim().min(2, "질문을 2자 이상 써 주세요.").max(300, "질문은 300자까지예요."),
  token: z.string().max(2048).optional(),
});

// 같은 서점·같은 질문 10분 캐시 (횟수 미포함). 서점 태그를 쓰는 멤버 결과는 방문자와 나눈다.
const cache = createMemo<AiSearchResult>(10 * 60 * 1000, 200);
const cached = new Map<string, number>();

const reply = (body: AiSearchResponse | AiFailure) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });

export async function POST(request: NextRequest) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ ok: false, kind: "input", message: parsed.error.issues[0].message });
  const { slug, question, token } = parsed.data;

  const supabase = await createClient();
  const { data: profile } = await supabase.rpc("public_store_profile", { p_slug: slug });
  if (!profile?.[0]?.is_open) return reply({ ok: false, kind: "input", message: "지금은 이용할 수 없는 서점이에요." });

  const member = await getStoreContext(slug);
  const userId = await currentUser();
  const { data: isAdmin } = userId ? await supabase.rpc("is_platform_admin") : { data: false };

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";
  const jar = await cookies();
  const sessionKey = jar.get(SESSION_COOKIE)?.value ?? randomUUID();
  const who: AiRequester = {
    userId,
    // IP는 되돌릴 수 없는 값으로만 남긴다
    ipHash: createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update(ip).digest("hex"),
    sessionKey,
  };
  if (!jar.get(SESSION_COOKIE)) {
    jar.set(SESSION_COOKIE, sessionKey, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 86_400, path: "/" });
  }

  // 방문자(멤버·슈퍼유저가 아닌 요청)는 봇 확인
  if (!member && !isAdmin) {
    const human = await verifyTurnstile({
      secret: process.env.TURNSTILE_SECRET_KEY,
      token,
      ip,
      production: process.env.NODE_ENV === "production",
    });
    if (!human) return reply({ ok: false, kind: "bot", message: "사람인지 확인하지 못했어요. 다시 시도해 주세요." });
  }

  const key = `${slug}|${member ? "member" : "public"}|${question.replace(/\s+/g, " ").toLowerCase()}`;
  const cacheHit = (cached.get(key) ?? 0) > Date.now();
  const quota = await recordAiUsage(slug, "search", who, question, cacheHit);
  if (!quota.allowed) return reply(quotaFailure(quota));

  let result: AiSearchResult;
  try {
    result = await cache(key, async () => {
      const tags = member
        ? [...new Set((await supabase.from("books").select("tags").eq("store_id", member.store.id).eq("is_active", true).not("tags", "eq", "{}").limit(200)).data?.flatMap((b) => b.tags) ?? [])].slice(0, 30)
        : [];
      return aiSearch({
        question,
        storeTags: tags,
        sendBookData: await yes24DataToAi(),
        generate: generateJson(),
        search: (query) => yes24Search(slug, query, 1),
      });
    });
    if (!cacheHit) cached.set(key, Date.now() + 10 * 60 * 1000);
    if (cached.size > 500) cached.clear();
  } catch (error) {
    console.error("AI 검색 실패", error);
    return reply({ ok: false, kind: "ai", message: E_AI_SEARCH });
  }

  const { chips, candidates, suggestions } = result;
  const reasons = candidates.map((c) => c.reason);
  if (!member) {
    return reply({ ok: true, viewer: "visitor", chips, suggestions, reasons, books: candidates.map((c) => toVisitorBook(c.book)) });
  }
  const repo = await storeBookRepo(member.store.id);
  const isbns = candidates.flatMap((c) => c.book.isbn13 ?? []);
  const records = isbns.length ? await repo.byIsbns(isbns) : [];
  return reply({
    ok: true,
    viewer: "member",
    chips,
    suggestions,
    reasons,
    books: withStoreBooks(candidates.map((c) => c.book), records),
    target: { slug: member.store.slug, writable: member.writable },
  });
}
