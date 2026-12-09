"use client";

// N-02 콘텐츠 작성·수정
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteContent, saveContent } from "@/app/actions/contents";
import type { DraftResponse } from "@/app/api/ai-content/route";
import { findStoreBooks } from "@/app/actions/stock";
import { BookCode } from "@/components/book-code";
import { BookPicker } from "@/components/book-picker";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, selectClass } from "@/components/inventory/ui";
import { textareaClass } from "@/components/orders/customer-form";
import { Cover } from "@/components/storefront/book";
import { useToast } from "@/components/toast";
import { ERROR_VISIBLE_MS } from "@/lib/ui-timing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CHANNELS, CHECK_NOTICE, TONES, type ContentChannel } from "@/lib/contents/labels";
import { pickResult, type PickerBook } from "@/lib/stock/picker";

export type EditorBook = { id: string; bookCode: string; title: string; variantLabel: string | null; coverUrl: string | null };
export type EditorValues = {
  channel: ContentChannel;
  audience: string;
  tone: (typeof TONES)[number];
  memo: string;
  body: string;
  aiGenerated: boolean;
};

export function ContentEditor({ slug, book: initialBook, initial, contentId, canDelete, remaining, isOwner }: {
  slug: string;
  book?: EditorBook;
  initial: EditorValues;
  contentId?: string;
  canDelete?: boolean;
  /** 이번 달 남은 AI 횟수 */
  remaining: number;
  isOwner: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [book, setBook] = useState(initialBook);
  const [values, setValues] = useState(initial);
  const [options, setOptions] = useState<string[]>([]);
  const [error, setError] = useState<{ message: string; limit: boolean }>();
  useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(undefined), ERROR_VISIBLE_MS);
    return () => clearTimeout(id);
  }, [error]);
  const [left, setLeft] = useState(remaining);
  const [generating, setGenerating] = useState(false);
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const [choices, setChoices] = useState<PickerBook[]>([]);
  const editor = useRef<HTMLTextAreaElement>(null);
  const set = <K extends keyof EditorValues>(key: K, value: EditorValues[K]) => setValues((v) => ({ ...v, [key]: value }));
  const base = `/s/${slug}/contents`;

  const choose = (picked: PickerBook) => {
    setChoices([]);
    setText("");
    setBook({ id: picked.id, bookCode: picked.bookCode, title: picked.title, variantLabel: picked.variantLabel, coverUrl: null });
  };

  function find(event: React.FormEvent) {
    event.preventDefault();
    void findStoreBooks(slug, text).then((books) => {
      const picked = pickResult(books);
      if (picked.kind === "one") choose(picked.book);
      else if (picked.kind === "choose") setChoices(picked.books);
      else toast("error", "서점에 없는 책이에요. 도서를 먼저 등록해 주세요.");
    });
  }

  async function generate() {
    if (!book) return;
    setGenerating(true);
    setError(undefined);
    try {
      const response = await fetch("/api/ai-content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, bookId: book.id, channel: values.channel, audience: values.audience, tone: values.tone, memo: values.memo }),
      });
      const result = (await response.json()) as DraftResponse;
      // 실패해도 입력값과 편집 중인 글은 그대로 둔다
      if (!result.ok) return setError({ message: result.message, limit: result.kind === "limit" });
      setLeft((n) => Math.max(n - 1, 0));
      if (result.drafts.length > 1) setOptions(result.drafts);
      else {
        setOptions([]);
        setValues((v) => ({ ...v, body: result.drafts[0], aiGenerated: true }));
      }
    } catch {
      setError({ message: "초안을 만들지 못했어요. 직접 작성하거나 다시 시도해 주세요", limit: false });
    } finally {
      setGenerating(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(values.body);
      toast("success", "복사했어요.");
    } catch {
      toast("error", "복사하지 못했어요. 글을 길게 눌러 복사해 주세요.");
    }
  }

  function save() {
    if (!book) return;
    start(async () => {
      const result = await saveContent(slug, { bookId: book.id, ...values }, contentId);
      if (!result.ok) return toast("error", result.error);
      toast("success", "콘텐츠를 저장했어요.");
      router.push(base);
    });
  }

  const remove = () =>
    start(async () => {
      const result = await deleteContent(slug, contentId!);
      if (!result.ok) return toast("error", result.error);
      toast("success", "삭제했어요.");
      router.push(base);
    });

  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <section aria-label="도서" className="flex flex-col gap-2 card p-3">
        {book ? (
          <div className="flex flex-wrap items-center gap-3">
            <Cover src={book.coverUrl} className="h-16 w-11" />
            <div className="min-w-0 flex-1">
              <p className="break-keep font-medium">{book.title}</p>
              <BookCode code={book.bookCode} variantLabel={book.variantLabel} />
            </div>
            {!contentId && <Button type="button" variant="outline" className="min-h-11" onClick={() => setBook(undefined)}>변경</Button>}
          </div>
        ) : (
          <form onSubmit={find} className="flex items-end gap-2">
            <Field label="도서 (도서 코드·ISBN·제목)" htmlFor="content-book" className="flex-1">
              <Input id="content-book" value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
            </Field>
            <Button type="submit" variant="outline" className="min-h-11">찾기</Button>
          </form>
        )}
      </section>

      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm font-medium">채널</legend>
        <div className="flex flex-wrap gap-2">
          {Object.entries(CHANNELS).map(([value, c]) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center rounded-lg border px-3 text-sm has-checked:bg-primary has-checked:text-primary-foreground">
              <input type="radio" name="channel" className="sr-only" checked={values.channel === value} onChange={() => { set("channel", value as ContentChannel); setOptions([]); }} />
              {c.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="대상 독자" htmlFor="content-audience">
          <Input id="content-audience" value={values.audience} maxLength={100} onChange={(e) => set("audience", e.target.value)} />
        </Field>
        <Field label="말투" htmlFor="content-tone">
          <select id="content-tone" className={selectClass} value={values.tone} onChange={(e) => set("tone", e.target.value as EditorValues["tone"])}>
            {TONES.map((tone) => <option key={tone}>{tone}</option>)}
          </select>
        </Field>
      </div>
      <Field label="서점 메모 (500자까지)" htmlFor="content-memo">
        <textarea id="content-memo" rows={3} maxLength={500} className={textareaClass} value={values.memo} onChange={(e) => set("memo", e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" className="min-h-11" disabled={!book || generating} onClick={() => void generate()}>
          {generating ? "만드는 중…" : values.body || options.length ? "✨ 다시 만들기" : "✨ 초안 만들기"}
        </Button>
        <span className="text-sm text-muted-foreground">남은 AI {left}회</span>
      </div>
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-warn-border bg-warn/50 p-3 text-sm text-warn-foreground">
          <span>{error.message}</span>
          {error.limit && isOwner && <Link href={`/s/${slug}/settings/billing`} className="inline-flex min-h-11 items-center underline">요금제 보기</Link>}
        </div>
      )}

      <p className="rounded-lg bg-muted p-3 text-sm">⚠ {CHECK_NOTICE}</p>
      {options.length > 0 && (
        <ul aria-label="POP 시안" className="flex flex-col gap-2">
          {options.map((option, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3">
              <span className="min-w-0 break-keep">{option} <span className="text-xs text-muted-foreground">{option.length}자</span></span>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => { setValues((v) => ({ ...v, body: option, aiGenerated: true })); editor.current?.focus(); }}
              >
                {i + 1}안 쓰기
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Field label="내용" htmlFor="content-body">
        <textarea ref={editor} id="content-body" rows={10} maxLength={5000} className={textareaClass} value={values.body} onChange={(e) => set("body", e.target.value)} />
        <span className="text-right text-xs text-muted-foreground">{values.body.length}자</span>
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        {contentId && book && (
          <Button asChild variant="outline" className="min-h-11"><Link href={`${base}/new?copy=${contentId}`}>복제</Link></Button>
        )}
        {contentId && canDelete && (
          <ConfirmDialog
            title="삭제할까요?"
            description="이 콘텐츠를 삭제해요. 되돌릴 수 없어요."
            confirmLabel="삭제"
            danger
            onConfirm={remove}
            trigger={<Button type="button" variant="outline" className="min-h-11" disabled={pending}>삭제</Button>}
          />
        )}
        <Button type="button" variant="outline" className="min-h-11" disabled={!values.body} onClick={() => void copy()}>복사</Button>
        <Button type="button" className="min-h-11" disabled={pending || !book || !values.body.trim()} onClick={save}>저장</Button>
      </div>
      {choices.length > 0 && <BookPicker books={choices} onSelect={choose} onClose={() => setChoices([])} />}
    </div>
  );
}
