"use client";

// L-03 AI 검색 결과. 질문 제출(POST)로만 AI를 부른다: 새로고침·프리페치로 횟수가 늘지 않게.
import Link from "next/link";
import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { Chip } from "@/components/chip";
import { BookList, BookRow, Yes24Source } from "@/components/storefront/book";
import { ViewToggle } from "@/components/storefront/view-toggle";
import type { View } from "@/components/storefront/view-mode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AiFailure } from "@/lib/ai/quota";
import type { AiSearchResponse } from "@/lib/ai/response";

type Turnstile = {
  render: (el: HTMLElement, options: { sitekey: string; callback: (token: string) => void; "expired-callback": () => void }) => string;
  reset: (id: string) => void;
};
declare global {
  interface Window { turnstile?: Turnstile }
}

const MIN_CANDIDATES = 3;

export function AiSearch({ slug, base, initialQuestion, siteKey, initialView = "list" }: {
  slug: string;
  /** 처음 열 보기(쿠키에 저장해 둔 값) */
  initialView?: View;
  base: string;
  initialQuestion: string;
  /** 방문자이고 Turnstile 키가 있을 때만 */
  siteKey?: string;
}) {
  const [question, setQuestion] = useState(initialQuestion);
  const [view, setView] = useState<View>(initialView);
  const [asked, setAsked] = useState(initialQuestion);
  const [result, setResult] = useState<AiSearchResponse | AiFailure>();
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState(0);
  const [token, setToken] = useState<string>();
  const widget = useRef<{ id?: string }>({});
  const box = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  const ask = useCallback(async (text: string, botToken?: string) => {
    const value = text.trim();
    if (value.length < 2) return setResult({ ok: false, kind: "input", message: "질문을 2자 이상 써 주세요." });
    setLoading(true);
    setStage(0);
    setAsked(value);
    setResult(undefined);
    window.history.replaceState(null, "", `${base}/ai-search?q=${encodeURIComponent(value)}`);
    const timer = setTimeout(() => setStage(1), 1500);
    try {
      const response = await fetch("/api/ai-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, question: value, token: botToken }),
      });
      setResult((await response.json()) as AiSearchResponse | AiFailure);
    } catch {
      setResult({ ok: false, kind: "ai", message: "지금은 AI 검색이 어려워요" });
    } finally {
      clearTimeout(timer);
      setLoading(false);
      // Turnstile 토큰은 한 번만 쓸 수 있다
      if (widget.current.id) {
        setToken(undefined);
        window.turnstile?.reset(widget.current.id);
      }
    }
  }, [slug, base]);

  const renderWidget = useCallback(() => {
    if (!siteKey || !box.current || !window.turnstile || widget.current.id) return;
    widget.current.id = window.turnstile.render(box.current, {
      sitekey: siteKey,
      callback: setToken,
      "expired-callback": () => setToken(undefined),
    });
  }, [siteKey]);

  // 랜딩에서 질문을 들고 온 경우 한 번 실행한다(방문자는 봇 확인이 끝난 뒤)
  useEffect(() => {
    if (started.current || !initialQuestion || (siteKey && !token)) return;
    started.current = true;
    void ask(initialQuestion, token);
  }, [ask, initialQuestion, siteKey, token]);

  const generalSearch = (
    <Button asChild variant="outline" className="min-h-11">
      <Link href={`${base}/search?q=${encodeURIComponent(asked.slice(0, 100))}`} prefetch={false}>일반 검색으로 보기</Link>
    </Button>
  );

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question, token);
        }}
      >
        <label htmlFor="ai-question" className="sr-only">AI에게 물어볼 질문</label>
        <Input id="ai-question" value={question} maxLength={300} placeholder="예: 초등 4학년이 좋아할 과학책" onChange={(e) => setQuestion(e.target.value)} />
        <Button type="submit" className="min-h-11 shrink-0" disabled={loading || (!!siteKey && !token)}>✨ AI로 찾기</Button>
      </form>
      {siteKey && (
        <>
          <div ref={box} />
          <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={renderWidget} />
        </>
      )}

      {loading && <p role="status">{stage === 0 ? "조건을 정리하는 중…" : "책을 찾는 중…"}</p>}

      {result && !result.ok && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-warn-border bg-warn/50 p-3 text-sm text-warn-foreground">
          <p>{result.message}</p>
          {asked && <div>{generalSearch}</div>}
        </div>
      )}

      {result?.ok && (
        <>
          {result.chips.length > 0 && (
            <ul aria-label="적용한 조건" className="flex flex-wrap gap-1">
              {result.chips.map((chip) => <li key={chip}><Chip className="border">{chip}</Chip></li>)}
            </ul>
          )}
          {result.books.length > 0 && (
            <>
              <div className="flex justify-end"><ViewToggle view={view} onSelect={setView} /></div>
              <BookList view={view} label="AI 추천 도서">
                {result.books.map((book, i) => {
                  const href = book.isbn13 ? `${base}/book/${book.isbn13}` : null;
                  return result.viewer === "member" ? (
                    <BookRow key={book.key} view={view} viewer="member" book={result.books[i]} href={href} target={result.target} reason={result.reasons[i]} />
                  ) : (
                    <BookRow key={book.key} view={view} viewer="visitor" book={book} href={href} reason={result.reasons[i]} />
                  );
                })}
              </BookList>
              <Yes24Source />
            </>
          )}
          {result.books.length < MIN_CANDIDATES && (
            <div className="flex flex-col gap-2 rounded-lg border bg-card p-3">
              <p className="text-sm">조건을 조금 넓혀 볼까요?</p>
              <div className="flex flex-wrap gap-2">
                {result.suggestions.map((s) => (
                  <Button key={s} type="button" variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={() => setQuestion(`${asked} ${s}`.slice(0, 300))}>
                    {s}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <div>{generalSearch}</div>
        </>
      )}
    </div>
  );
}
