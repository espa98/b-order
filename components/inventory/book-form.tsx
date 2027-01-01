"use client";

// K-02 도서 등록. K-05의 간이 등록 모달에서도 쓴다(onCreated).
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { createBook, findSameIsbn, lookupBook, type Yes24Candidate } from "@/app/actions/stock";
import { ScanButton } from "@/components/scan/scan-button";
import { BookCode } from "@/components/book-code";
import { FormField } from "@/components/form-field";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon } from "@/lib/format";
import { E_VARIANT } from "@/lib/stock/messages";
import type { PickerBook } from "@/lib/stock/picker";
import { bookCreateSchema, type BookCreateValues } from "@/lib/stock/schemas";
import { Field, linkClass, selectClass } from "./ui";

const EMPTY: BookCreateValues = {
  isbn13: "", yes24_goods_no: "", title: "", author: "", publisher: "", list_price: "",
  variant_label: "", price: "", safety_stock: "0", default_supplier_id: "", tags: "", memo: "",
};

export function BookForm({ slug, suppliers, initialIsbn = "", onCreated }: {
  slug: string;
  suppliers: { id: string; name: string }[];
  initialIsbn?: string;
  onCreated?: (book: { id: string; bookCode: string }, isbn13: string) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const { register, handleSubmit, setValue, setError, setFocus, watch, formState: { errors } } = useForm({
    resolver: zodResolver(bookCreateSchema),
    defaultValues: { ...EMPTY, isbn13: initialIsbn },
  });
  const [text, setText] = useState(initialIsbn);
  const [candidates, setCandidates] = useState<Yes24Candidate[]>([]);
  const [notice, setNotice] = useState("");
  const [same, setSame] = useState<PickerBook[]>([]);
  const [searching, startSearch] = useTransition();
  const [saving, startSave] = useTransition();
  const isbn = watch("isbn13").replace(/[\s-]/g, "");

  useEffect(() => {
    let current = true;
    if (!/^\d{13}$/.test(isbn)) setSame([]);
    else findSameIsbn(slug, isbn).then((books) => current && setSame(books));
    return () => { current = false; };
  }, [slug, isbn]);

  const fill = useCallback((book: Yes24Candidate) => {
    setValue("isbn13", book.isbn13 ?? "");
    setValue("yes24_goods_no", book.goodsNo);
    setValue("title", book.title);
    setValue("author", book.author);
    setValue("publisher", book.publisher);
    setValue("list_price", book.listPrice === null ? "" : String(book.listPrice));
    setCandidates([]);
  }, [setValue]);

  const find = useCallback((value: string) => {
    if (!value.trim()) return;
    startSearch(async () => {
      const digits = value.replace(/[\s-]/g, "");
      if (/^\d{13}$/.test(digits)) setValue("isbn13", digits);
      const result = await lookupBook(slug, value);
      setNotice(result.error ?? (result.candidates.length ? "" : "예스24에서 찾지 못했어요. 직접 입력해 주세요."));
      // ISBN으로 1건이면 바로 채운다
      if (/^\d{13}$/.test(digits) && result.candidates.length === 1) fill(result.candidates[0]);
      else setCandidates(result.candidates);
    });
  }, [slug, setValue, fill]);

  useEffect(() => { if (initialIsbn) find(initialIsbn); }, [initialIsbn, find]);

  const submit = handleSubmit((_, event) => {
    // 검증을 통과한 원래 문자열을 보낸다(서버가 다시 검증한다)
    const values = watch();
    event?.preventDefault();
    if (same.length && !values.variant_label.trim()) {
      setError("variant_label", { message: E_VARIANT }, { shouldFocus: true });
      return;
    }
    startSave(async () => {
      const result = await createBook(slug, values);
      if (!result.ok) return toast("error", result.error);
      toast("success", `도서 코드 ${result.bookCode}를 발급했어요.`);
      if (onCreated) onCreated(result, values.isbn13.replace(/[\s-]/g, ""));
      else router.push(`/s/${slug}/books/${result.bookCode}`);
    });
  });

  const field = (name: keyof BookCreateValues, label: string, props: React.ComponentProps<"input"> = {}) => (
    <FormField label={label} error={errors[name]?.message} {...props} {...register(name)} />
  );

  return (
    <div className="flex w-full max-w-xl flex-col gap-4">
      <form
        role="search"
        className="flex items-end gap-2"
        onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); find(text); }}
      >
        <Field label="① 찾기 (ISBN·바코드 또는 제목)" htmlFor="book-lookup" className="flex-1">
          <Input id="book-lookup" value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
        </Field>
        <ScanButton onIsbn={(isbn) => { setText(isbn); find(isbn); }} />
        <Button type="submit" variant="outline" className="min-h-11" disabled={searching}>예스24 검색</Button>
      </form>
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {candidates.length > 0 && (
        <ul aria-label="예스24 검색 결과" className="flex flex-col gap-1">
          {candidates.map((c) => (
            <li key={c.goodsNo}>
              <button type="button" onClick={() => fill(c)} className="min-h-11 w-full rounded-lg border p-2 text-left text-sm hover:bg-muted">
                <span className="font-medium">{c.title}</span>
                <span className="block text-muted-foreground">
                  {[c.author, c.publisher, c.listPrice === null ? "" : formatWon(c.listPrice)].filter(Boolean).join(" · ")}
                </span>
              </button>
            </li>
          ))}
          <li className="text-xs text-muted-foreground">출처: 예스24</li>
        </ul>
      )}

      {same.length > 0 && (
        <section aria-label="같은 ISBN 안내" className="flex flex-col gap-2 rounded-lg border border-warn-border bg-warn/50 p-3 text-sm text-warn-foreground">
          <p className="font-medium">이 ISBN으로 등록된 도서가 {same.length}건 있어요</p>
          <ul>
            {same.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2">
                <BookCode code={b.bookCode} variantLabel={b.variantLabel} />
                <span>{formatWon(b.price)}</span>
                <span>보유 {b.onHand}</span>
                <Link href={`/s/${slug}/receipts/new?book=${b.bookCode}`} className={linkClass}>기존 도서에 입고하기</Link>
              </li>
            ))}
          </ul>
          <Button type="button" variant="outline" className="min-h-11 w-fit" onClick={() => setFocus("variant_label")}>
            새 도서로 등록(구분명 입력)
          </Button>
        </section>
      )}

      <form noValidate method="post" onSubmit={(e) => { e.stopPropagation(); void submit(e); }} className="flex flex-col gap-3">
        <input type="hidden" {...register("yes24_goods_no")} />
        {field("isbn13", "ISBN (선택)", { inputMode: "numeric" })}
        {field("title", "제목")}
        {field("author", "저자")}
        {field("publisher", "출판사")}
        {field("list_price", "정가(원)", { inputMode: "numeric" })}
        {field("variant_label", "구분명 (예: 사인본, 중고 A급)")}
        {field("price", "판매가(원, 필수)", { inputMode: "numeric" })}
        {field("safety_stock", "안전 재고", { inputMode: "numeric" })}
        <Field label="기본 매입처" htmlFor="book-supplier">
          <select id="book-supplier" className={selectClass} {...register("default_supplier_id")}>
            <option value="">없음</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        {field("tags", "태그 (쉼표로 구분)")}
        {field("memo", "내부 메모")}
        <Button type="submit" className="min-h-11" disabled={saving}>도서 등록</Button>
      </form>
    </div>
  );
}
