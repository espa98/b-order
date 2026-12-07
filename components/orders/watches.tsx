"use client";

// 입고 안내 대상 (F-CUST-05): 등록, 안내 문구 복사, "안내함"
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addWatch, markNotified, searchBooksForWatch } from "@/app/actions/customers";
import { BookCode } from "@/components/book-code";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { restockMessage } from "@/lib/orders/message";
import type { Watch } from "@/lib/orders/queries";
import type { PickerBook } from "@/lib/stock/picker";
import { CustomerSearch } from "./customer-picker";

export function NotifiedButton({ slug, watchId, onDone }: { slug: string; watchId: string; onDone?: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      className="min-h-11"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await markNotified(slug, watchId);
          if (!result.ok) return toast("error", result.error);
          toast("success", "안내함으로 표시했어요.");
          onDone?.();
          router.refresh();
        })
      }
    >
      안내함
    </Button>
  );
}

/** 입고 저장 후 보여 주는 대상 목록 */
export function WatchList({ slug, storeName, watches }: { slug: string; storeName: string; watches: Watch[] }) {
  const toast = useToast();
  const [done, setDone] = useState<string[]>([]);
  const left = watches.filter((w) => !done.includes(w.id));

  async function copy(watch: Watch) {
    try {
      await navigator.clipboard.writeText(restockMessage(watch.customerName, watch.title, storeName));
      toast("success", "안내 문구를 복사했어요.");
    } catch {
      toast("error", "복사하지 못했어요.");
    }
  }

  return (
    <section aria-label="입고 안내 대상" className="flex flex-col gap-2">
      <h3 className="font-semibold">입고 안내 대상 {left.length}명</h3>
      <ul className="flex flex-col gap-2">
        {left.map((w) => (
          <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-2 text-sm">
            <span>{w.customerName} {w.phone} · {w.title}</span>
            <span className="flex gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => void copy(w)}>문구 복사</Button>
              <NotifiedButton slug={slug} watchId={w.id} onDone={() => setDone((d) => [...d, w.id])} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function useAddWatch(slug: string) {
  const router = useRouter();
  const toast = useToast();
  const [, start] = useTransition();
  return (bookId: string, customerId: string) =>
    start(async () => {
      const result = await addWatch(slug, bookId, customerId);
      if (!result.ok) return toast("error", result.error);
      toast("success", "입고 안내 대상에 넣었어요.");
      router.refresh();
    });
}

/** K-03: 이 도서를 기다리는 고객 추가 */
export function AddCustomerWatch({ slug, bookId }: { slug: string; bookId: string }) {
  const add = useAddWatch(slug);
  return <CustomerSearch slug={slug} label="안내할 고객 검색" onSelect={(c) => add(bookId, c.id)} />;
}

/** C-02: 이 고객이 기다리는 도서 추가 */
export function AddBookWatch({ slug, customerId }: { slug: string; customerId: string }) {
  const add = useAddWatch(slug);
  const [text, setText] = useState("");
  const [books, setBooks] = useState<PickerBook[]>();
  const [pending, start] = useTransition();

  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => setBooks(await searchBooksForWatch(slug, text)));
        }}
      >
        <label htmlFor="watch-book" className="sr-only">안내할 도서 검색</label>
        <Input id="watch-book" value={text} maxLength={100} placeholder="안내할 도서(제목·도서 코드·ISBN)" onChange={(e) => setText(e.target.value)} />
        <Button type="submit" variant="outline" className="min-h-11 shrink-0" disabled={pending}>도서 찾기</Button>
      </form>
      {books && (books.length === 0 ? (
        <p role="status" className="text-sm">서점에 없는 책이에요.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {books.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                className="min-h-11 w-full rounded-lg border p-2 text-left text-sm hover:bg-muted"
                onClick={() => { setBooks(undefined); setText(""); add(b.id, customerId); }}
              >
                <BookCode code={b.bookCode} variantLabel={b.variantLabel} /> {b.title}
              </button>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
