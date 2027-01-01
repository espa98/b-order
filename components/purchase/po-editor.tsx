"use client";

// K-15 발주서 작성·수정. 바코드를 이어서 찍으면 같은 도서는 수량이 늘어난다.
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { savePurchaseOrder } from "@/app/actions/purchase";
import { findStoreBooks } from "@/app/actions/stock";
import { BookCode } from "@/components/book-code";
import { BookPicker } from "@/components/book-picker";
import { ScanButton } from "@/components/scan/scan-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { BookForm } from "@/components/inventory/book-form";
import { SupplierButton } from "@/components/inventory/supplier-form";
import { Field, selectClass } from "@/components/inventory/ui";
import { useIdemKey } from "@/components/inventory/use-idem-key";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon } from "@/lib/format";
import type { PoLine } from "@/lib/purchase/queries";
import { pickResult, type PickerBook } from "@/lib/stock/picker";

type Supplier = { id: string; name: string; contact?: string | null; phone?: string | null; fax?: string | null };
type Line = { book: PickerBook; qty: string; memo: string };

export type PoDraft = { poId: string | null; supplierId: string; expectedAt: string; memo: string; lines: PoLine[] };

const digits = (v: string) => v.replace(/\D/g, "");

export function PurchaseOrderEditor({ slug, suppliers: initialSuppliers, draft }: {
  slug: string;
  suppliers: Supplier[];
  draft: PoDraft;
}) {
  const router = useRouter();
  const toast = useToast();
  const [added, setAdded] = useState<Supplier[]>([]);
  const suppliers = [...initialSuppliers, ...added.filter((a) => !initialSuppliers.some((s) => s.id === a.id))];
  const [supplierId, setSupplierId] = useState(draft.supplierId);
  const [expectedAt, setExpectedAt] = useState(draft.expectedAt);
  const [memo, setMemo] = useState(draft.memo);
  const [lines, setLines] = useState<Line[]>(() => draft.lines.map((l) => ({ ...l, qty: String(l.qty) })));
  const [text, setText] = useState("");
  const [choices, setChoices] = useState<PickerBook[]>([]);
  const [missing, setMissing] = useState("");
  const [registering, setRegistering] = useState(false);
  const [pending, start] = useTransition();
  const idemKey = useIdemKey();
  const search = useRef<HTMLInputElement>(null);

  const supplier = suppliers.find((s) => s.id === supplierId);
  const quantity = lines.reduce((sum, l) => sum + (Number(l.qty) || 0), 0);
  const amount = lines.reduce((sum, l) => sum + (Number(l.qty) || 0) * (l.book.listPrice ?? 0), 0);
  const incomplete = !supplierId || lines.length === 0 || lines.some((l) => !Number(l.qty));

  function add(book: PickerBook) {
    setChoices([]);
    setMissing("");
    setLines((current) => current.some((l) => l.book.id === book.id)
      ? current.map((l) => (l.book.id === book.id ? { ...l, qty: String(Number(l.qty || 0) + 1) } : l))
      : [...current, { book, qty: "1", memo: "" }]);
    search.current?.focus();
  }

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

  const change = (bookId: string, patch: Partial<Line>) =>
    setLines((current) => current.map((l) => (l.book.id === bookId ? { ...l, ...patch } : l)));

  function save(confirm: boolean) {
    start(async () => {
      const values = {
        supplierId, expectedAt, memo, poId: draft.poId,
        items: lines.map((l) => ({ bookId: l.book.id, qty: Number(l.qty), memo: l.memo })),
      };
      const result = await savePurchaseOrder(slug, { ...values, idemKey: idemKey(values) }, confirm);
      if (!result.ok) return toast("error", result.error);
      if (result.confirmError) toast("error", result.confirmError);
      else toast("success", confirm ? "발주를 확정했어요." : "작성 중으로 저장했어요.");
      router.push(`/s/${slug}/purchase-orders/${result.id}`);
    });
  }

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="매입처" htmlFor="po-supplier">
          <div className="flex gap-2">
            <select id="po-supplier" className={selectClass} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">선택</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <SupplierButton slug={slug} label="+ 새 매입처" onSaved={(s) => { setAdded((list) => [...list, s]); setSupplierId(s.id); }} />
          </div>
        </Field>
        <Field label="입고 희망일 (선택)" htmlFor="po-expected">
          <Input id="po-expected" type="date" value={expectedAt} onChange={(e) => setExpectedAt(e.target.value)} />
        </Field>
      </div>
      {supplier && (
        <div aria-label="매입처 정보" role="group" className="text-sm text-muted-foreground">
          <p>담당자 {supplier.contact || "-"} · 전화 {supplier.phone || "-"} · 팩스 {supplier.fax || "-"}</p>
          {!supplier.fax && <p role="alert" className="text-destructive">팩스 번호가 없어요. 매입처 정보에 넣어 주세요.</p>}
        </div>
      )}

      <form onSubmit={find} className="flex items-end gap-2">
        <Field label="품목 (바코드·도서 코드·ISBN·제목)" htmlFor="po-search" className="flex-1">
          <Input ref={search} id="po-search" value={text} maxLength={100} autoComplete="off" onChange={(e) => setText(e.target.value)} />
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
        <ul aria-label="발주 품목" className="flex flex-col gap-2">
          {lines.map((line) => (
            <li key={line.book.id} className="grid grid-cols-2 items-end gap-2 rounded-lg border bg-card p-3 md:grid-cols-[7rem_6rem_minmax(0,1fr)_auto]">
              <div className="col-span-2 min-w-0 md:col-span-4">
                <BookCode code={line.book.bookCode} variantLabel={line.book.variantLabel} />
                <p className="break-keep">{line.book.title}</p>
                <p className="text-sm text-muted-foreground">
                  ISBN {line.book.isbn13 ?? "-"} · 보유 {line.book.onHand} · 가용 {line.book.available}
                </p>
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-sm font-medium">정가</span>
                <span className="flex min-h-11 items-center">{line.book.listPrice === null ? "-" : formatWon(line.book.listPrice)}</span>
              </div>
              <Field label="발주수량" htmlFor={`qty-${line.book.id}`}>
                <Input id={`qty-${line.book.id}`} inputMode="numeric" value={line.qty} onChange={(e) => change(line.book.id, { qty: digits(e.target.value) })} />
              </Field>
              <Field label="항목 메모 (발주서에 인쇄)" htmlFor={`memo-${line.book.id}`} className="col-span-2 md:col-span-1">
                <Input id={`memo-${line.book.id}`} value={line.memo} maxLength={200} onChange={(e) => change(line.book.id, { memo: e.target.value })} />
              </Field>
              <Button
                type="button"
                variant="outline"
                className="col-span-2 min-h-11 justify-self-end md:col-span-1"
                aria-label={`${line.book.bookCode} 빼기`}
                onClick={() => setLines((current) => current.filter((l) => l.book.id !== line.book.id))}
              >
                빼기
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm font-medium">품목 {lines.length}종 · 수량 {quantity}권 · 정가 합계 {formatWon(amount)}</p>
      <Field label="요청 메모 (발주서에 인쇄)" htmlFor="po-memo">
        <Input id="po-memo" value={memo} maxLength={500} onChange={(e) => setMemo(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11" disabled={pending || incomplete} onClick={() => save(false)}>작성 중으로 저장</Button>
        <ConfirmDialog
          title="발주를 확정할까요?"
          description="확정하면 발주서를 고칠 수 없어요."
          confirmLabel="확정"
          onConfirm={() => save(true)}
          trigger={<Button type="button" className="min-h-11" disabled={pending || incomplete}>발주 확정</Button>}
        />
      </div>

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
