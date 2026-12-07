"use client";

// 주문 등록 중 간이 도서 등록: 판매가만 넣으면 된다 (F-ORD-01, UF-07)
import { useState, useTransition } from "react";
import { createBook, findStoreBooks, type Yes24Candidate } from "@/app/actions/stock";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/inventory/ui";
import { formatWon } from "@/lib/format";
import type { PickerBook } from "@/lib/stock/picker";

/** candidate가 있으면 예스24 정보로, 없으면 직접 입력 */
export function QuickRegister({ slug, candidate, initialIsbn = "", onCreated, onCancel }: {
  slug: string;
  candidate?: Yes24Candidate;
  initialIsbn?: string;
  onCreated: (book: PickerBook) => void;
  onCancel: () => void;
}) {
  const toast = useToast();
  const [title, setTitle] = useState(candidate?.title ?? "");
  const [price, setPrice] = useState(candidate?.listPrice ? String(candidate.listPrice) : "");
  const [pending, start] = useTransition();

  function save(event: React.FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    start(async () => {
      const result = await createBook(slug, {
        isbn13: candidate?.isbn13 ?? initialIsbn,
        yes24_goods_no: candidate?.goodsNo ?? "",
        title,
        author: candidate?.author ?? "",
        publisher: candidate?.publisher ?? "",
        list_price: candidate?.listPrice ? String(candidate.listPrice) : "",
        variant_label: "", price, safety_stock: "0", default_supplier_id: "", tags: "", memo: "",
      });
      if (!result.ok) return toast("error", result.error);
      toast("success", `도서 코드 ${result.bookCode}를 발급했어요.`);
      const [book] = await findStoreBooks(slug, result.bookCode);
      if (book) onCreated(book);
    });
  }

  return (
    <section aria-label="간이 도서 등록" className="flex flex-col gap-2 rounded-lg border bg-card p-3">
      <p className="text-sm font-medium">서점에 없는 책이에요. 판매가만 넣고 등록할까요?</p>
      {candidate && (
        <p className="text-sm text-muted-foreground">
          {[candidate.title, candidate.author, candidate.publisher, candidate.listPrice ? `정가 ${formatWon(candidate.listPrice)}` : ""]
            .filter(Boolean).join(" · ")}
        </p>
      )}
      <form onSubmit={save} className="flex flex-wrap items-end gap-2">
        {!candidate && (
          <Field label="제목" htmlFor="quick-title" className="w-full">
            <Input id="quick-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </Field>
        )}
        <Field label="판매가(원)" htmlFor="quick-price" className="w-36">
          <Input id="quick-price" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} />
        </Field>
        <Button type="submit" className="min-h-11" disabled={pending || !title.trim() || !price}>등록하고 담기</Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>닫기</Button>
      </form>
    </section>
  );
}
