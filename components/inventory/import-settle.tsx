"use client";

// K-12 입고 정리: CSV로 등록했지만 아직 입고하지 않은 도서에 매입처·매입율·수량을 넣고 입고 전표로 저장한다.
// 재고는 receive_stock(입고 전표)으로만 들어간다. 매입처마다 전표가 하나씩 생기고, 전표마다 명세서 번호가 필요하다.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { receiveStock } from "@/app/actions/stock";
import { BookCode } from "@/components/book-code";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PendingImportBook } from "@/lib/books/import-queries";
import { formatWon } from "@/lib/format";
import { parseRate, unitCostOf } from "@/lib/stock/lots";
import { invoiceProblem, savedKey, sendReceipts, splitReceipt } from "@/lib/stock/split-receipt";
import { SupplierButton } from "./supplier-form";
import { Field, selectClass, Table } from "./ui";

type Supplier = { id: string; name: string };
type RowState = { supplierId: string; rate: string; qty: string };

// 1,000종을 한꺼번에 그리면 느려서 나눠 보여 준다. 입력값은 페이지를 넘겨도 남는다.
const PAGE_SIZE = 200;

export function ImportSettle({ slug, books, suppliers: initialSuppliers, today }: {
  slug: string; books: PendingImportBook[]; suppliers: Supplier[]; today: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  const [rows, setRows] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(books.map((b) => [b.id, { supplierId: "", rate: "", qty: b.qty ? String(b.qty) : "" }])));
  const [bulkSupplier, setBulkSupplier] = useState("");
  const [bulkRate, setBulkRate] = useState("");
  const [receivedAt, setReceivedAt] = useState(today);
  const [invoices, setInvoices] = useState<Record<string, string>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [invoiceErrors, setInvoiceErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const [page, setPage] = useState(0);
  // 나눠 저장하다 실패하면 다음 순번부터 이어서 붙인다
  const saved = useRef(new Map<string, number>());
  // 매입처가 여럿이면 전표도 여럿이다. 다시 눌러도 같은 전표는 같은 키로 보낸다(C-04).
  const keys = useRef(new Map<string, string>());
  const keyFor = (payload: unknown) => {
    const text = JSON.stringify(payload);
    if (!keys.current.has(text)) keys.current.set(text, crypto.randomUUID());
    return keys.current.get(text)!;
  };

  const row = (id: string) => rows[id] ?? { supplierId: "", rate: "", qty: "" };
  const set = (id: string, patch: Partial<RowState>) => {
    setRows((current) => ({ ...current, [id]: { ...row(id), ...patch } }));
    setRowErrors((current) => ({ ...current, [id]: "" }));
  };
  const qtyOf = (id: string) => Number(row(id).qty) || 0;
  const active = books.filter((b) => qtyOf(b.id) > 0);
  const activeSuppliers = [...new Set(active.map((b) => row(b.id).supplierId).filter(Boolean))];
  const nameOf = (id: string) => suppliers.find((s) => s.id === id)?.name ?? "";
  const booksOf = (supplierId: string) => active.filter((b) => row(b.id).supplierId === supplierId);
  const receiptCount = activeSuppliers.reduce((sum, id) => sum + splitReceipt(booksOf(id), "").length, 0);
  const pageCount = Math.max(1, Math.ceil(books.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1); // 저장해서 목록이 줄면 마지막 페이지로
  const visible = books.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  /** 모든 도서에 같은 값을 한꺼번에 넣는다. 매입처와 매입율은 따로 적용한다. */
  function applyToAll(patch: Partial<RowState>) {
    setRows((current) => Object.fromEntries(books.map((b) => [b.id, { ...(current[b.id] ?? { supplierId: "", rate: "", qty: "" }), ...patch }])));
    setRowErrors({});
  }
  function applySupplier() {
    if (!bulkSupplier) return toast("error", "일괄 적용할 매입처를 선택해 주세요.");
    applyToAll({ supplierId: bulkSupplier });
  }
  function applyRate() {
    const rate = parseRate(bulkRate);
    if (typeof rate !== "number") return toast("error", "매입율은 0~100, 소수 첫째 자리까지 넣어 주세요.");
    applyToAll({ rate: bulkRate.trim() });
  }

  function save() {
    if (active.length === 0) return toast("error", "수량을 넣은 도서가 없어요.");
    const errors: Record<string, string> = {};
    const invoiceProblems: Record<string, string> = {};
    for (const b of active) {
      const r = row(b.id);
      if (!r.supplierId) errors[b.id] = "매입처를 선택해 주세요.";
      else if (!r.rate.trim() || typeof parseRate(r.rate) !== "number") errors[b.id] = "매입율을 0~100, 소수 첫째 자리까지 넣어 주세요.";
    }
    for (const id of activeSuppliers) {
      const invoiceNo = invoices[id]?.trim() ?? "";
      const problem = invoiceNo
        ? invoiceProblem(invoiceNo, booksOf(id).length, saved.current.get(savedKey(id, invoiceNo)))
        : "명세서 번호를 입력해 주세요.";
      if (problem) invoiceProblems[id] = problem;
    }
    // 다른 페이지의 오류는 안 보이므로 첫 오류가 있는 페이지로 옮긴다
    const firstError = books.findIndex((b) => errors[b.id]);
    if (firstError >= 0) setPage(Math.floor(firstError / PAGE_SIZE));
    setRowErrors(errors);
    setInvoiceErrors(invoiceProblems);
    if (Object.keys(errors).length || Object.keys(invoiceProblems).length) return;

    start(async () => {
      let received = 0;
      const groups = activeSuppliers.map((supplierId) => ({
        supplierId,
        invoiceNo: invoices[supplierId].trim(),
        items: booksOf(supplierId).map((b) => {
          const rate = parseRate(row(b.id).rate) as number;
          return { bookId: b.id, qty: qtyOf(b.id), unitCost: unitCostOf(b.listPrice, rate), purchaseRate: rate };
        }),
      }));
      const { failed } = await sendReceipts(groups, saved.current, async ({ supplierId, invoiceNo, items }) => {
        const values = { supplierId, receivedAt, invoiceNo, items };
        const result = await receiveStock(slug, { ...values, idemKey: keyFor(values) });
        if (result.ok) received += items.reduce((sum, i) => sum + i.qty, 0);
        return result;
      });
      if (failed) toast("error", `${nameOf(failed.supplierId)}: ${failed.error}`);
      if (received > 0) {
        toast("success", `${received}권을 입고했어요.`);
        router.refresh();
      }
    });
  }

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <p className="text-sm break-keep text-muted-foreground">
        CSV로 등록한 도서 {books.length}권이에요. 매입처·매입율·수량을 넣고 저장하면 입고 전표가 만들어지고 재고가 들어가요. 수량을 비워 둔 도서는 나중에 정리해도 돼요.
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <Field label="매입처" htmlFor="bulk-supplier" className="w-56">
          <select id="bulk-supplier" className={selectClass} value={bulkSupplier} onChange={(e) => setBulkSupplier(e.target.value)}>
            <option value="">선택</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Button type="button" variant="outline" className="min-h-11" onClick={applySupplier}>매입처 일괄 적용</Button>
        <SupplierButton slug={slug} label="+ 새 매입처" onSaved={(s) => { setSuppliers((list) => [...list, s]); setBulkSupplier(s.id); }} />
        <Field label="매입율(%)" htmlFor="bulk-rate" className="w-32">
          <Input id="bulk-rate" inputMode="decimal" value={bulkRate} onChange={(e) => setBulkRate(e.target.value.replace(/[^\d.]/g, ""))} />
        </Field>
        <Button type="button" variant="outline" className="min-h-11" onClick={applyRate}>매입율 일괄 적용</Button>
        <Field label="입고일" htmlFor="settle-date" className="w-44">
          <Input id="settle-date" type="date" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
        </Field>
      </div>

      <Table label="입고 정리 대기 도서" head={["도서", "정가", "매입처", "매입율(%)", "단가", "수량"]}>
        {visible.map((b) => {
          const r = row(b.id);
          const rate = parseRate(r.rate);
          const cost = unitCostOf(b.listPrice, typeof rate === "number" ? rate : null);
          return (
            <tr key={b.id} className="align-top">
              <td className="max-w-64 whitespace-normal">
                <BookCode code={b.bookCode} /> {b.title}
                {rowErrors[b.id] && <p role="alert" className="text-sm text-destructive">{rowErrors[b.id]}</p>}
              </td>
              <td className="text-right">{b.listPrice === null ? "-" : formatWon(b.listPrice)}</td>
              <td>
                <label htmlFor={`supplier-${b.id}`} className="sr-only">{b.title} 매입처</label>
                <select id={`supplier-${b.id}`} className={`${selectClass} min-w-36`} value={r.supplierId} onChange={(e) => set(b.id, { supplierId: e.target.value })}>
                  <option value="">선택</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </td>
              <td>
                <label htmlFor={`rate-${b.id}`} className="sr-only">{b.title} 매입율</label>
                <Input id={`rate-${b.id}`} inputMode="decimal" className="w-24" value={r.rate} onChange={(e) => set(b.id, { rate: e.target.value.replace(/[^\d.]/g, "") })} />
              </td>
              <td className="text-right">{cost === null ? "-" : formatWon(cost)}</td>
              <td>
                <label htmlFor={`qty-${b.id}`} className="sr-only">{b.title} 수량</label>
                <Input id={`qty-${b.id}`} inputMode="numeric" className="w-20" value={r.qty} onChange={(e) => set(b.id, { qty: e.target.value.replace(/\D/g, "") })} />
              </td>
            </tr>
          );
        })}
      </Table>

      {pageCount > 1 && (
        <nav aria-label="도서 페이지" className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="min-h-11" disabled={current === 0} onClick={() => setPage(current - 1)}>이전 {PAGE_SIZE}종</Button>
          <span className="text-sm">{current + 1} / {pageCount} 페이지</span>
          <Button type="button" variant="outline" className="min-h-11" disabled={current === pageCount - 1} onClick={() => setPage(current + 1)}>다음 {PAGE_SIZE}종</Button>
        </nav>
      )}

      {activeSuppliers.length > 0 && (
        <div className="grid gap-3 md:grid-cols-3">
          {activeSuppliers.map((id) => (
            <Field key={id} label={`${nameOf(id)} 명세서 번호`} htmlFor={`invoice-${id}`}>
              <Input
                id={`invoice-${id}`}
                value={invoices[id] ?? ""}
                maxLength={50}
                aria-invalid={!!invoiceErrors[id]}
                onChange={(e) => { setInvoices((c) => ({ ...c, [id]: e.target.value })); setInvoiceErrors((c) => ({ ...c, [id]: "" })); }}
              />
              {invoiceErrors[id] && <p role="alert" className="text-sm text-destructive">{invoiceErrors[id]}</p>}
            </Field>
          ))}
        </div>
      )}

      <p className="text-sm font-medium">
        입고할 도서 {active.length}종 · {active.reduce((sum, b) => sum + qtyOf(b.id), 0)}권 · 매입처 {activeSuppliers.length}곳(전표 {receiptCount}건)
      </p>
      {(pageCount > 1 || receiptCount > activeSuppliers.length) && (
        <p className="text-sm break-keep text-muted-foreground">
          저장하면 모든 페이지에서 수량을 넣은 도서가 입고돼요. 전표는 {PAGE_SIZE}종씩 나뉘고 명세서 번호 뒤에 -1, -2가 붙어요.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11 md:w-48" disabled={pending} onClick={save}>입고 저장</Button>
        <Button asChild variant="outline" className="min-h-11"><Link href={`/s/${slug}/books`}>도서 목록</Link></Button>
      </div>
    </div>
  );
}
