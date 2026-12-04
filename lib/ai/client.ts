// Gemini generateContent (https://ai.google.dev/api/generate-content). 서버에서만 쓴다: 키는 server.ts가 넣는다.
import type { z } from "zod";

/** gemini-2.5-flash는 2026-12-01 종료 예정이 지나 대체 모델을 쓴다(2026-12-04 확정). GEMINI_MODEL로 바꿀 수 있다. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const GEMINI_TIMEOUT_MS = 20_000;

export class AiError extends Error {
  constructor(readonly detail: string) {
    super("AI 호출 실패");
    this.name = "AiError";
  }
}

export type GeminiOptions = {
  apiKey: string | undefined;
  model?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

export type GenerateJson = <T>(request: {
  system: string;
  prompt: string;
  /** 응답 형식(JSON Schema) */
  jsonSchema: object;
  schema: z.ZodType<T>;
}) => Promise<T>;

export function createGeminiClient({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  baseUrl = "https://generativelanguage.googleapis.com/v1beta",
  fetchImpl = fetch,
  timeoutMs = GEMINI_TIMEOUT_MS,
}: GeminiOptions): GenerateJson {
  return async ({ system, prompt, jsonSchema, schema }) => {
    if (!apiKey) throw new AiError("GEMINI_API_KEY가 설정되지 않았습니다.");
    try {
      const response = await fetchImpl(`${baseUrl}/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", responseJsonSchema: jsonSchema },
        }),
      });
      if (!response.ok) throw new AiError(`HTTP ${response.status}`);
      const body = (await response.json()) as {
        promptFeedback?: { blockReason?: string };
        candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      };
      const candidate = body.candidates?.[0];
      const text = candidate?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("");
      if (!text) throw new AiError(`응답 없음 ${body.promptFeedback?.blockReason ?? candidate?.finishReason ?? ""}`);
      return schema.parse(JSON.parse(text));
    } catch (error) {
      if (error instanceof AiError) throw error;
      throw new AiError(error instanceof Error ? error.message : String(error));
    }
  };
}
