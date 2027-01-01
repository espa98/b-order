"use client";

// K-05 입고 전표 등록. 바코드를 이어서 찍으면 같은 도서는 수량이 늘어난다.
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { findStoreBooks, getLastCosts, receiveStock, type ReceiveCandidate } from "@/app/actions/stock";
import { AfterReceipt } from "@/components/orders/after-receipt";
import { BookCode } from "@/components/book-code";
import { BookPicker } from "@/components/book-picker";
import { ScanButton } from "@/components/scan/scan-button";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon } from "@/lib/format";
import { parseRate, unitCostOf, type LastCost } from "@/lib/stock/lots";
import type { Watch } from "@/lib/orders/queries";
import { pickResult, type PickerBook } from "@/lib/stock/picker";
import { BookForm } from "./book-form";
import { SupplierButton } from "./supplier-form";
import { Field, selectClass } from "./ui";
import { useIdemKey } from "./use-idem-key";

/**
 * 입고 품목 한 줄. 같은 도서도 매입율이 다르면 줄을 나눈다.
 * 입력은 수량과 매입율뿐. rate가 null이면 고치지 않은 것: 그 매입처 최근 매입율.
 * 단가 = 정가 × 매입율, 매입금액 = 단가 × 수량 (계산해서 보여 준다).
 */
type Line = { key: number; book: PickerBook; qty: string; rate: string | null };
type Supplier = { id: string; name: string };

const digits = (v: string) => v.replace(/\D/g, "");

/** 취소한 전표를 다시 등록할 때 미리 채울 값 */
export type ReceiptDraft = {
  supplierId: string; receivedAt: string; invoiceNo: string;
  lines: { book: PickerBook; qty: number; rate: number | null }[];
};

export function ReceiptEditor({ slug, storeName, suppliers: initialSuppliers, today, initialBook, draft }: {
  slug: string;
  storeName: string;
  suppliers: Supplier[];
  today: string;
  initialBook?: PickerBook;
  draft?: ReceiptDraft;
}) {
  const toast = useToast();
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  const [supplierId, setSupplierId] = useState(() =>
    (draft && initialSuppliers.some((s) => s.id === draft.supplierId) ? draft.supplierId : ""));
  const [receivedAt, setReceivedAt] = useState(draft?.receivedAt ?? today);
  const [invoiceNo, setInvoiceNo] = useState(draft?.invoiceNo ?? "");
  const [invoiceError, setInvoiceError] = useState("");
  const invoiceInput = useRef<HTMLInputElement>(null);
  const nextKey = useRef(1);
  const newLine = (book: PickerBook, rate: string | null = null): Line =>
    ({ key: nextKey.current++, book, qty: "1", rate });
  const [lines, setLines] = useState<Line[]>(() => {
    if (draft) return draft.lines.map((l) => ({ ...newLine(l.book, l.rate === null ? "" : String(l.rate)), qty: String(l.qty) }));
    return initialBook ? [newLine(initialBook)] : [];
  });
  const [lastCosts, setLastCosts] = useState<Record<string, LastCost>>({});
  const [text, setText] = useState("");
  const [choices, setChoices] = useState<PickerBook[]>([]);
  const [missing, setMissing] = useState("");
  const [registering, setRegistering] = useState(false);
  const [saved, setSaved] = useState<{ candidates: ReceiveCandidate[]; watches: Watch[] }>();
  const [followUp, setFollowUp] = useState(false);
  const [pending, start] = useTransition();
  const idemKey = useIdemKey();
  const search = useRef<HTMLInputElement>(null);

  /** 화면에 보이는 매입율(고치지 않았으면 최근 매입율)과 계산한 단가·매입금액 */
  function valuesOf(line: Line) {
    const last = lastCosts[line.book.id];
    const rateText = line.rate ?? (last?.rate == null ? "" : String(last.rate));
    const rate = parseRate(rateText);
    const cost = unitCostOf(line.book.listPrice, typeof rate === "number" ? rate : null);
    const qty = Number(line.qty) || 0;
    return { rateText, rate, cost, qty, amount: qty * (cost ?? 0) };
  }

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

  // 이미 담은 도서면 그 도서의 마지막 줄 수량을 늘린다
  function add(book: PickerBook) {
    setChoices([]);
    setMissing("");
    setLines((current) => {
      const last = current.findLast((l) => l.book.id === book.id);
      return last
        ? current.map((l) => (l.key === last.key ? { ...l, qty: String(Number(l.qty || 0) + 1) } : l))
        : [...current, newLine(book)];
    });
    void loadCosts(supplierId, [book]);
    search.current?.focus();
  }

  /** 같은 도서를 다른 매입율로 한 줄 더 */
  function split(line: Line) {
    setLines((current) => {
      const at = current.findIndex((l) => l.key === line.key);
      return [...current.slice(0, at + 1), newLine(line.book, ""), ...current.slice(at + 1)];
    });
  }

  // 스캐너가 앞 검색이 끝나기 전에 다음 바코드를 보내도 입력은 비우고 순서대로 담는다
  function find(event: React.FormEvent) {
    event.preventDefault();
    lookup(text.trim());
  }

  /** 입력창에서 Enter를 치거나 카메라로 찍은 값 */
  function lookup(value: string) {
    if (!value) return;
    setText("");
    void findStoreBooks(slug, value).then((books) => {
      const picked = pickResult(books);
      if (picked.kind === "one") add(picked.book);
      else if (picked.kind === "choose") setChoices(picked.books);
      else setMissing(value);
    });
  }

  const change = (key: number, patch: Partial<Line>) =>
    setLines((current) => current.map((l) => (l.key === key ? { ...l, ...patch } : l)));


  const computed = lines.map((l) => ({ line: l, ...valuesOf(l) }));
  const totalQty = computed.reduce((sum, l) => sum + l.qty, 0);
  const totalCost = computed.reduce((sum, l) => sum + l.amount, 0);
  const badRate = computed.some((l) => l.rate === undefined);

  function save() {
    // 명세서 번호는 꼭 넣는다. 빠졌으면 이유를 보여 주고 그 칸으로 간다.
    if (!invoiceNo.trim()) {
      setInvoiceError("명세서 번호를 입력해 주세요.");
      invoiceInput.current?.focus();
      return;
    }
    start(async () => {
      const values = {
        supplierId,
        receivedAt,
        invoiceNo,
        items: computed.map((l) => ({
          bookId: l.line.book.id, qty: l.qty, unitCost: l.cost, purchaseRate: l.rate ?? null,
        })),
      };
      const result = await receiveStock(slug, { ...values, idemKey: idemKey(values) });
      if (!result.ok) return toast("error", result.error);
      toast("success", `${totalQty}권을 입고했어요.`);
      setSaved(result);
      setFollowUp(result.candidates.length > 0 || result.watches.length > 0);
    });
  }

  if (saved) {
    return (
      <div className="flex max-w-xl flex-col gap-3">
        <p role="status">입고를 저장했어요. 총 {totalQty}권</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="min-h-11"><Link href={`/s/${slug}/receipts`}>입고 목록 보기</Link></Button>
          <Button asChild variant="outline" className="min-h-11"><a href={`/s/${slug}/receipts/new`}>새 입고 전표</a></Button>
        </div>
        {followUp && (
          <AfterReceipt
            slug={slug}
            storeName={storeName}
            candidates={saved.candidates}
            watches={saved.watches}
            onClose={() => setFollowUp(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex max-w-5xl flex-col gap-4">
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
        <Field label="명세서 번호" htmlFor="receipt-invoice">
          <Input
            ref={invoiceInput}
            id="receipt-invoice"
            value={invoiceNo}
            maxLength={50}
            required
            aria-invalid={!!invoiceError}
            aria-describedby={invoiceError ? "receipt-invoice-error" : undefined}
            onChange={(e) => { setInvoiceNo(e.target.value); setInvoiceError(""); }}
          />
          {invoiceError && <p id="receipt-invoice-error" role="alert" className="text-sm text-destructive">{invoiceError}</p>}
        </Field>
      </div>

      <form onSubmit={find} className="flex items-end gap-2">
        <Field label="품목 (바코드·도서 코드·ISBN·제목)" htmlFor="receipt-search" className="flex-1">
          <Input ref={search} id="receipt-search" value={text} maxLength={100} autoComplete="off" autoFocus onChange={(e) => setText(e.target.value)} />
        </Field>
        <ScanButton onIsbn={lookup} />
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
          {computed.map(({ line, rateText, rate, cost, amount }) => {
            const id = `${line.key}`;
            return (
              <li
                key={line.key}
                className="grid grid-cols-2 items-end gap-2 rounded-lg border bg-card p-3 md:grid-cols-[minmax(0,1fr)_7rem_5rem_6rem_7rem_8rem]"
              >
                <div className="col-span-2 min-w-0 md:col-span-6">
                  <BookCode code={line.book.bookCode} variantLabel={line.book.variantLabel} />
                  <p className="break-keep">{line.book.title}</p>
                  <p className={line.book.onHand < 0 ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
                    현재 보유 {line.book.onHand}
                  </p>
                </div>
                <div className="flex min-w-0 flex-col gap-1 md:col-start-2">
                  <span className="text-sm font-medium">정가</span>
                  <span className="flex min-h-11 items-center">{line.book.listPrice === null ? "-" : formatWon(line.book.listPrice)}</span>
                </div>
                <Field label="수량" htmlFor={`qty-${id}`}>
                  <Input id={`qty-${id}`} inputMode="numeric" value={line.qty} onChange={(e) => change(line.key, { qty: digits(e.target.value) })} />
                </Field>
                <Field label="매입율(%)" htmlFor={`rate-${id}`}>
                  <Input
                    id={`rate-${id}`}
                    inputMode="decimal"
                    value={rateText}
                    placeholder="예: 65"
                    aria-invalid={rate === undefined}
                    onChange={(e) => change(line.key, { rate: e.target.value.replace(/[^\d.]/g, "") })}
                  />
                </Field>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-medium">단가</span>
                  <output aria-label="단가" htmlFor={`rate-${id}`} className="flex min-h-11 items-center">{cost === null ? "-" : formatWon(cost)}</output>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-medium">매입금액</span>
                  <output aria-label="매입금액" htmlFor={`rate-${id} qty-${id}`} className="flex min-h-11 items-center font-medium">{formatWon(amount)}</output>
                </div>
                {line.book.listPrice === null && (
                  <p className="col-span-2 text-sm text-muted-foreground md:col-span-6">정가가 없어 단가를 계산할 수 없어요. 도서 수정에서 정가를 넣어 주세요.</p>
                )}
                {rate === undefined && (
                  <p role="alert" className="col-span-2 text-sm text-destructive md:col-span-6">매입율은 0~100, 소수 첫째 자리까지 넣어 주세요.</p>
                )}
                <div className="col-span-2 flex flex-wrap justify-end gap-2 md:col-span-6">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    aria-label={`${line.book.bookCode} 다른 매입율 추가`}
                    onClick={() => split(line)}
                  >
                    + 다른 매입율
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    aria-label={`${line.book.bookCode} 빼기`}
                    onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))}
                  >
                    빼기
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-sm font-medium">합계 {totalQty}권 · 매입금액 {formatWon(totalCost)}</p>
      <p className="text-sm text-muted-foreground">단가 = 정가 × 매입율, 매입금액 = 단가 × 수량으로 계산해요. 같은 책도 매입율이 다르면 재고를 따로 관리해요.</p>
      <p className="text-sm text-muted-foreground">저장한 전표는 고칠 수 없어요. 잘못 입고하면 재고 조정(입고 오류)으로 바로잡아 주세요.</p>
      <Button
        type="button"
        className="min-h-11 md:w-48"
        onClick={save}
        disabled={pending || !supplierId || lines.length === 0 || lines.some((l) => !Number(l.qty)) || badRate}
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
