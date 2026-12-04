"use client";

// K-05 입고 전표 등록. 바코드를 이어서 찍으면 같은 도서는 수량이 늘어난다.
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { findStoreBooks, getLastCosts, receiveStock, type ReceiveCandidate } from "@/app/actions/stock";
import { BookCode } from "@/components/book-code";
import { BookPicker } from "@/components/book-picker";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon } from "@/lib/format";
import { pickResult, type PickerBook } from "@/lib/stock/picker";
import { BookForm } from "./book-form";
import { SupplierButton } from "./supplier-form";
import { Field, formatDateTime, selectClass } from "./ui";
import { useIdemKey } from "./use-idem-key";

/** cost가 null이면 직접 고치지 않은 것: 그 매입처 최근 매입가를 쓴다 */
type Line = { book: PickerBook; qty: string; cost: string | null };
type Supplier = { id: string; name: string };

export function ReceiptEditor({ slug, suppliers: initialSuppliers, today, initialBook }: {
  slug: string;
  suppliers: Supplier[];
  today: string;
  initialBook?: PickerBook;
}) {
  const toast = useToast();
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  const [supplierId, setSupplierId] = useState("");
  const [receivedAt, setReceivedAt] = useState(today);
  const [invoiceNo, setInvoiceNo] = useState("");
  const [lines, setLines] = useState<Line[]>(initialBook ? [{ book: initialBook, qty: "1", cost: null }] : []);
  const [lastCosts, setLastCosts] = useState<Record<string, number>>({});
  const [text, setText] = useState("");
  const [choices, setChoices] = useState<PickerBook[]>([]);
  const [missing, setMissing] = useState("");
  const [registering, setRegistering] = useState(false);
  const [candidates, setCandidates] = useState<ReceiveCandidate[] | null>(null);
  const [pending, start] = useTransition();
  const idemKey = useIdemKey();
  const search = useRef<HTMLInputElement>(null);

  const costOf = (line: Line) => line.cost ?? String(lastCosts[line.book.id] ?? "");

  async function loadCosts(supplier: string, books: PickerBook[]) {
    if (!supplier || books.length === 0) return;
    const costs = await getLastCosts(slug, supplier, books.map((b) => b.id));
    setLastCosts((current) => ({ ...current, ...costs }));
  }

  function chooseSupplier(id: string) {
    setSupplierId(id);
    setLastCosts({});
    void loadCosts(id, lines.map((l) => l.book));
  }

  function add(book: PickerBook) {
    setChoices([]);
    setMissing("");
    setLines((current) =>
      current.some((l) => l.book.id === book.id)
        ? current.map((l) => (l.book.id === book.id ? { ...l, qty: String(Number(l.qty || 0) + 1) } : l))
        : [...current, { book, qty: "1", cost: null }],
    );
    void loadCosts(supplierId, [book]);
    search.current?.focus();
  }

  // 스캐너가 앞 검색이 끝나기 전에 다음 바코드를 보내도 입력은 비우고 순서대로 담는다
  function find(event: React.FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText("");
    void findStoreBooks(slug, value).then((books) => {
      const picked = pickResult(books);
      if (picked.kind === "one") add(picked.book);
      else if (picked.kind === "choose") setChoices(picked.books);
      else setMissing(value);
    });
  }

  const change = (id: string, patch: Partial<Line>) =>
    setLines((current) => current.map((l) => (l.book.id === id ? { ...l, ...patch } : l)));

  const totalQty = lines.reduce((sum, l) => sum + (Number(l.qty) || 0), 0);
  const totalCost = lines.reduce((sum, l) => sum + (Number(l.qty) || 0) * (Number(costOf(l)) || 0), 0);
  const digits = (v: string) => v.replace(/\D/g, "");

  function save() {
    start(async () => {
      const values = {
        supplierId,
        receivedAt,
        invoiceNo,
        items: lines.map((l) => ({ bookId: l.book.id, qty: Number(l.qty), unitCost: costOf(l) === "" ? null : Number(costOf(l)) })),
      };
      const result = await receiveStock(slug, { ...values, idemKey: idemKey(values) });
      if (!result.ok) return toast("error", result.error);
      toast("success", `${totalQty}권을 입고했어요.`);
      setCandidates(result.candidates);
    });
  }

  if (candidates) {
    return (
      <div className="flex max-w-xl flex-col gap-3">
        <p role="status">입고를 저장했어요. 총 {totalQty}권</p>
        {candidates.length > 0 && (
          <section aria-label="기다리는 주문" className="flex flex-col gap-2 rounded-lg border p-3">
            <h2 className="font-semibold">기다리는 주문 {new Set(candidates.map((c) => c.order_id)).size}건이 있어요</h2>
            <ul className="flex flex-col gap-1 text-sm">
              {candidates.map((c) => (
                <li key={`${c.order_id}-${c.book_id}`}>
                  {formatDateTime(c.created_at)} · {c.order_no} · {c.customer_name} · {c.title} ({c.book_code}) {c.needed}권
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">예약은 아직 연결되지 않았어요(준비 중).</p>
          </section>
        )}
        <div className="flex flex-wrap gap-2">
          <Button asChild className="min-h-11"><Link href={`/s/${slug}/receipts`}>입고 목록 보기</Link></Button>
          <Button asChild variant="outline" className="min-h-11"><a href={`/s/${slug}/receipts/new`}>새 입고 전표</a></Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="매입처" htmlFor="receipt-supplier">
          <div className="flex gap-2">
            <select id="receipt-supplier" className={selectClass} value={supplierId} onChange={(e) => chooseSupplier(e.target.value)}>
              <option value="">선택</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <SupplierButton
              slug={slug}
              label="+ 새 매입처"
              onSaved={(s) => { setSuppliers((list) => [...list, s]); chooseSupplier(s.id); }}
            />
          </div>
        </Field>
        <Field label="입고일" htmlFor="receipt-date">
          <Input id="receipt-date" type="date" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
        </Field>
        <Field label="명세서 번호 (선택)" htmlFor="receipt-invoice">
          <Input id="receipt-invoice" value={invoiceNo} maxLength={50} onChange={(e) => setInvoiceNo(e.target.value)} />
        </Field>
      </div>

      <form onSubmit={find} className="flex items-end gap-2">
        <Field label="품목 (바코드·도서 코드·ISBN·제목)" htmlFor="receipt-search" className="flex-1">
          <Input ref={search} id="receipt-search" value={text} maxLength={100} autoComplete="off" autoFocus onChange={(e) => setText(e.target.value)} />
        </Field>
        <Button type="submit" variant="outline" className="min-h-11">담기</Button>
      </form>
      {missing && (
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
          <span>‘{missing}’: 서점에 없는 책입니다. 등록할까요?</span>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setRegistering(true)}>간이 등록</Button>
        </div>
      )}

      {lines.length > 0 && (
        <ul aria-label="입고 품목" className="flex flex-col gap-2">
          {lines.map((line) => (
            <li key={line.book.id} className="grid grid-cols-2 items-end gap-2 rounded-lg border p-3 md:grid-cols-[1fr_5rem_8rem_auto]">
              <div className="col-span-2 min-w-0 md:col-span-1">
                <BookCode code={line.book.bookCode} variantLabel={line.book.variantLabel} />
                <p className="break-keep">{line.book.title}</p>
                <p className={line.book.onHand < 0 ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
                  현재 보유 {line.book.onHand}
                </p>
              </div>
              <Field label="수량" htmlFor={`qty-${line.book.id}`}>
                <Input id={`qty-${line.book.id}`} inputMode="numeric" value={line.qty} onChange={(e) => change(line.book.id, { qty: digits(e.target.value) })} />
              </Field>
              <Field label="매입가(원)" htmlFor={`cost-${line.book.id}`}>
                <Input id={`cost-${line.book.id}`} inputMode="numeric" value={costOf(line)} onChange={(e) => change(line.book.id, { cost: digits(e.target.value) })} />
              </Field>
              <Button
                type="button"
                variant="outline"
                className="col-span-2 min-h-11 md:col-span-1"
                aria-label={`${line.book.bookCode} 빼기`}
                onClick={() => setLines((current) => current.filter((l) => l.book.id !== line.book.id))}
              >
                빼기
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm font-medium">합계 {totalQty}권 · {formatWon(totalCost)}</p>
      <p className="text-sm text-muted-foreground">저장한 전표는 고칠 수 없어요. 잘못 입고하면 재고 조정(입고 오류)으로 바로잡아 주세요.</p>
      <Button
        type="button"
        className="min-h-11 md:w-48"
        onClick={save}
        disabled={pending || !supplierId || lines.length === 0 || lines.some((l) => !Number(l.qty))}
      >
        입고 저장
      </Button>

      {choices.length > 0 && <BookPicker books={choices} onSelect={add} onClose={() => setChoices([])} />}
      {registering && (
        <Modal title="간이 도서 등록" onClose={() => setRegistering(false)}>
          <BookForm
            slug={slug}
            suppliers={suppliers}
            initialIsbn={/^\d{13}$/.test(missing) ? missing : ""}
            onCreated={(created) => {
              setRegistering(false);
              void findStoreBooks(slug, created.bookCode).then((books) => books[0] && add(books[0]));
            }}
          />
        </Modal>
      )}
    </div>
  );
}
