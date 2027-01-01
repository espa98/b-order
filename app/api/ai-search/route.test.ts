import { NextRequest } from "next/server";
import { expect, test, vi } from "vitest";
import { POST } from "./route";

const calls = vi.hoisted(() => ({ ai: 0, cacheHits: [] as boolean[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "session" }), set: () => {} }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string) => ({ data: name === "public_store_profile" ? [{ is_open: true }] : false }),
  }),
}));
vi.mock("@/lib/store/context", () => ({ getStoreContext: async () => null }));
vi.mock("@/lib/ai/turnstile", () => ({ verifyTurnstile: async () => true }));
vi.mock("@/lib/yes24/server", () => ({ yes24Search: async () => ({ books: [], total: 0 }) }));
vi.mock("@/lib/books/store-repo", () => ({ storeBookRepo: async () => null }));
vi.mock("@/lib/ai/search", () => ({
  aiSearch: async () => {
    calls.ai += 1;
    return { chips: [], candidates: [], suggestions: [] };
  },
}));
vi.mock("@/lib/ai/server", () => ({
  currentUser: async () => undefined,
  generateJson: () => async () => ({}),
  yes24DataToAi: async () => false,
  recordAiUsage: async (_slug: string, _kind: string, _who: unknown, _query: string, cacheHit: boolean) => {
    calls.cacheHits.push(cacheHit);
    return { allowed: true };
  },
}));

const ask = (question: string) =>
  POST(new NextRequest("http://localhost/api/ai-search", { method: "POST", body: JSON.stringify({ slug: "demo", question }) }));

test("결과 캐시에서 밀려난 질문은 다시 한도를 검사하고 횟수에 넣는다", async () => {
  await ask("첫 번째 질문");
  await ask("첫 번째 질문"); // 캐시 응답
  expect(calls.cacheHits).toEqual([false, true]);
  expect(calls.ai).toBe(1);

  for (let i = 0; i < 200; i++) await ask(`다른 질문 ${i}`); // 캐시(200개)를 가득 채운다
  calls.ai = 0;
  calls.cacheHits = [];
  await ask("첫 번째 질문");

  // 캐시로 기록했으면 AI를 부르지 않아야 한다
  expect({ cacheHit: calls.cacheHits[0], aiCalls: calls.ai }).toEqual({ cacheHit: false, aiCalls: 1 });
});
