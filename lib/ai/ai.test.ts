import { describe, expect, it, vi } from "vitest";
import { toVisitorBook } from "@/lib/books/view";
import type { Yes24Book } from "@/lib/yes24/types";
import { AiError, createGeminiClient, type GenerateJson } from "./client";
import { draftContent, type ContentInput } from "./content";
import { quotaFailure } from "./quota";
import { aiSearch } from "./search";
import { verifyTurnstile } from "./turnstile";

const book = (n: number): Yes24Book => ({
  goodsNo: String(n), isbn13: `979110000${String(n).padStart(4, "0")}`, title: `비밀제목${n}`, author: `비밀저자${n}`,
  publisher: "p", publishDate: null, listPrice: 1000,
});
const conditions = {
  audience: "초등", topic: "과학", level: "", format: "", exclude: ["만화"], queries: ["초등 과학", "과학 실험"], suggestions: ["넓힐까요?"],
};
const search = async (q: string) => ({ books: q === "초등 과학" ? [book(1), book(2)] : [book(2), book(3)], total: 2 });

describe("AI 도서 검색", () => {
  it("스위치가 꺼져 있으면 예스24 응답을 AI에 보내지 않는다", async () => {
    const prompts: string[] = [];
    const generate: GenerateJson = async ({ prompt, schema }) => {
      prompts.push(prompt);
      return schema.parse(conditions);
    };
    const result = await aiSearch({ question: "과학책", sendBookData: false, generate, search });

    expect(prompts).toHaveLength(1);
    expect(prompts.join()).not.toMatch(/비밀/);
    expect(result.chips).toEqual(["초등", "과학", "제외: 만화"]);
    expect(result.candidates.map((c) => c.book.goodsNo)).toEqual(["1", "2", "3"]); // 번갈아, 중복 없이
    expect(result.candidates[0].reason).toContain("초등 · 과학");
  });

  it("스위치가 켜져 있어도 조회된 책만 보여 준다", async () => {
    const generate: GenerateJson = async ({ schema, prompt }) =>
      schema.parse(prompt.includes("목록:") ? { picks: [{ index: 2, reason: "이유" }, { index: 99, reason: "지어낸 책" }] } : conditions);
    const result = await aiSearch({ question: "과학책", sendBookData: true, generate, search });
    expect(result.candidates).toEqual([{ book: book(3), reason: "이유" }]);
  });

  it("방문자에게 내보내는 책에는 판매가·재고 키가 없다", async () => {
    const generate: GenerateJson = async ({ schema }) => schema.parse(conditions);
    const { candidates } = await aiSearch({ question: "과학책", sendBookData: false, generate, search });
    const json = JSON.stringify(candidates.map((c) => toVisitorBook(c.book)));
    expect(json).not.toMatch(/"(price|onHand|reserved|available|storeBooks)"/);
  });
});

describe("Gemini 클라이언트", () => {
  const schema = { parse: (v: unknown) => v } as never;
  const request = { system: "s", prompt: "p", jsonSchema: {}, schema };

  it("키는 헤더로 보내고 JSON 응답을 읽는다", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json({ candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }] }));
    await expect(createGeminiClient({ apiKey: "secret", fetchImpl })(request)).resolves.toEqual({ a: 1 });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toContain("/models/gemini-3.5-flash-lite:generateContent");
    expect(String(url)).not.toContain("secret");
    expect(init?.headers).toMatchObject({ "x-goog-api-key": "secret" });
  });

  it.each([
    ["HTTP 오류", async () => new Response("{}", { status: 429 })],
    ["차단된 응답", async () => Response.json({ promptFeedback: { blockReason: "SAFETY" } })],
    ["JSON이 아님", async () => Response.json({ candidates: [{ content: { parts: [{ text: "안녕" }] } }] })],
  ])("%s는 AiError", async (_name, fetchImpl) => {
    await expect(createGeminiClient({ apiKey: "k", fetchImpl: fetchImpl as typeof fetch })(request)).rejects.toThrow(AiError);
  });

  it("키가 없으면 부르지 않는다", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(createGeminiClient({ apiKey: undefined, fetchImpl })(request)).rejects.toThrow(AiError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("콘텐츠 초안", () => {
  const input: ContentInput = {
    channel: "instagram", storeName: "서점 A", title: "책", author: "", variantLabel: "", tags: [], audience: "", tone: "다정한", memo: "",
  };
  const answer = (value: object): GenerateJson => async ({ schema }) => schema.parse(value);

  it("인스타그램은 해시태그를 붙인다", async () => {
    await expect(draftContent(input, answer({ drafts: ["본문"], hashtags: ["#책 추천", "서점"] })))
      .resolves.toEqual(["본문\n\n#책추천 #서점"]);
  });

  it("본문이 짧으면 한 번만 다시 요청하고 더 긴 쪽을 쓴다", async () => {
    const bodies = ["짧".repeat(300), "긴".repeat(700)];
    const generate = vi.fn(async ({ schema }) => schema.parse({ drafts: [bodies.shift() ?? "x"], hashtags: [] })) as unknown as GenerateJson;
    const [draft] = await draftContent({ ...input, channel: "facebook_blog" }, generate);
    expect(draft).toHaveLength(700);
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("POP은 3안이 아니면 실패", async () => {
    await expect(draftContent({ ...input, channel: "pop" }, answer({ drafts: ["1", "2", "3", "4"], hashtags: [] })))
      .resolves.toEqual(["1", "2", "3"]);
    await expect(draftContent({ ...input, channel: "pop" }, answer({ drafts: ["1"], hashtags: [] }))).rejects.toThrow(AiError);
  });
});

it("한도 문구: 방문자에게는 숫자를 알리지 않는다", () => {
  expect(quotaFailure({ allowed: false, reason: "RATE", retry_after: 12 }).message).toBe("잠시 후 다시 시도해 주세요. (12초 후 가능)");
  expect(quotaFailure({ allowed: false, reason: "LIMIT_STORE", limit: 300, caller: "public" }).message)
    .toBe("오늘은 AI 검색을 더 쓸 수 없어요. 일반 검색을 이용해 주세요");
  expect(quotaFailure({ allowed: false, reason: "LIMIT_STORE", limit: 300, caller: "member" }).message).toContain("(300)");
});

describe("Turnstile", () => {
  const ok = async () => Response.json({ success: true });
  it("키가 없으면 개발에서는 통과, 운영에서는 거절", async () => {
    expect(await verifyTurnstile({ secret: undefined, token: undefined, ip: "1", production: false })).toBe(true);
    expect(await verifyTurnstile({ secret: undefined, token: "t", ip: "1", production: true })).toBe(false);
  });
  it("키가 있으면 토큰을 확인한다", async () => {
    expect(await verifyTurnstile({ secret: "s", token: undefined, ip: "1", production: false, fetchImpl: ok })).toBe(false);
    expect(await verifyTurnstile({ secret: "s", token: "t", ip: "1", production: true, fetchImpl: ok })).toBe(true);
    const no = async () => Response.json({ success: false });
    expect(await verifyTurnstile({ secret: "s", token: "t", ip: "1", production: true, fetchImpl: no })).toBe(false);
  });
});
