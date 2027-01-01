"use client";

// O-02 주문 등록: ① 고객 ② 도서 ③ 접수
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createOrder } from "@/app/actions/orders";
import { findStoreBooks, lookupBook, type Yes24Candidate } from "@/app/actions/stock";
import { BookCode } from "@/components/book-code";
import { BookPicker } from "@/components/book-picker";
import { ScanButton } from "@/components/scan/scan-button";
import { Field, selectClass } from "@/components/inventory/ui";
import { useIdemKey } from "@/components/inventory/use-idem-key";
import { StockBadge } from "@/components/stock-badge";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon } from "@/lib/format";
import { CHANNEL_LABELS, type OrderChannel } from "@/lib/orders/labels";
import type { CustomerHit } from "@/lib/orders/queries";
import { pickResult, type PickerBook } from "@/lib/stock/picker";
import { textareaClass } from "./customer-form";
import { CustomerSearch } from "./customer-picker";
import { QuickRegister } from "./quick-register";

type Line = { book: PickerBook; quantity: number; unitPrice: string };

const CHANNEL_KEY = "bo_order_channel";
const sectionClass = "flex flex-col gap-3 card p-3 md:p-4";

export function OrderEditor({ slug, members, myId, initialBooks, initialIsbn }: {
  slug: string;
  members: { id: string; name: string }[];
  myId: string;
  initialBooks: PickerBook[];
  /** 서점에 없는 책으로 들어온 경우 */
  initialIsbn?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [customer, setCustomer] = useState<CustomerHit>();
  const [lines, setLines] = useState<Line[]>(
    initialBooks.length === 1 ? [{ book: initialBooks[0], quantity: 1, unitPrice: String(initialBooks[0].price) }] : [],
  );
  const [choices, setChoices] = useState<PickerBook[]>(initialBooks.length > 1 ? initialBooks : []);
  const [text, setText] = useState("");
  const [missing, setMissing] = useState("");
  const [candidates, setCandidates] = useState<Yes24Candidate[]>();
  const [register, setRegister] = useState<{ candidate?: Yes24Candidate; isbn?: string }>();
  const [channel, setChannel] = useState<OrderChannel>("phone");
  const [assigneeId, setAssigneeId] = useState(myId);
  const [memo, setMemo] = useState("");
  const [pending, start] = useTransition();
  const [searching, startSearch] = useTransition();
  const idemKey = useIdemKey();
  const search = useRef<HTMLInputElement>(null);
  const looked = useRef(false);

  // 마지막에 쓴 접수 경로를 기억한다 (UF-08)
  useEffect(() => {
    const saved = localStorage.getItem(CHANNEL_KEY);
    if (saved && saved in CHANNEL_LABELS) setChannel(saved as OrderChannel);
  }, []);

  // 랜딩에서 서점에 없는 책으로 온 경우: 예스24 정보를 채워 간이 등록을 연다
  useEffect(() => {
    if (!initialIsbn || looked.current) return;
    looked.current = true;
    startSearch(async () => {
      const result = await lookupBook(slug, initialIsbn);
      setRegister({ candidate: result.candidates[0], isbn: initialIsbn });
    });
  }, [slug, initialIsbn]);

  function add(book: PickerBook) {
    setChoices([]);
    setMissing("");
    setCandidates(undefined);
    setRegister(undefined);
    setLines((current) =>
      current.some((l) => l.book.id === book.id)
        ? current.map((l) => (l.book.id === book.id ? { ...l, quantity: Math.min(l.quantity + 1, 99) } : l))
        : [...current, { book, quantity: 1, unitPrice: String(book.price) }],
    );
    search.current?.focus();
  }

  // 스캐너가 이어서 보내도 입력은 바로 비운다. 서점 도서를 먼저 찾는다.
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
      else {
        setMissing(value);
        setCandidates(undefined);
      }
    });
  }

  const searchYes24 = (value: string) =>
    startSearch(async () => {
      if (!value) return toast("error", "검색어를 넣어 주세요.");
      setMissing(value);
      setText("");
      const result = await lookupBook(slug, value);
      if (result.error) toast("error", result.error);
      setCandidates(result.candidates);
    });

  /** 같은 ISBN이 이미 서점에 있으면 그 도서를 담는다 */
  async function chooseCandidate(candidate: Yes24Candidate) {
    const existing = candidate.isbn13 ? await findStoreBooks(slug, candidate.isbn13) : [];
    const picked = pickResult(existing);
    if (picked.kind === "one") return add(picked.book);
    if (picked.kind === "choose") return setChoices(picked.books);
    setCandidates(undefined);
    setRegister({ candidate });
  }

  const change = (id: string, patch: Partial<Line>) =>
    setLines((current) => current.map((l) => (l.book.id === id ? { ...l, ...patch } : l)));

  const totalQty = lines.reduce((sum, l) => sum + l.quantity, 0);
  const total = lines.reduce((sum, l) => sum + l.quantity * Number(l.unitPrice || 0), 0);

  function submit() {
    if (!customer) return toast("error", "고객을 선택해 주세요.");
    if (lines.length === 0) return toast("error", "책을 한 권 이상 담아 주세요");
    start(async () => {
      const values = {
        customerId: customer.id,
        channel,
        assigneeId,
        memo,
        items: lines.map((l) => ({ bookId: l.book.id, quantity: l.quantity, unitPrice: Number(l.unitPrice || 0) })),
      };
      // 같은 내용으로 다시 누르면 같은 키: 주문은 1건
      const result = await createOrder(slug, { ...values, idemKey: idemKey(values) });
      if (!result.ok) return toast("error", result.error);
      localStorage.setItem(CHANNEL_KEY, channel);
      toast("success", `주문 ${result.orderNo}이 등록됐어요`);
      router.push(`/s/${slug}/orders/${result.orderId}`);
    });
  }

  return (
    <div className="flex w-full max-w-3xl flex-col gap-4">
      <section aria-label="① 고객" className={sectionClass}>
        <h2 className="font-semibold">① 고객</h2>
        {customer ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3 text-sm">
            <span>
              <strong>{customer.name}</strong> {customer.maskedPhone} · 누적 주문 {customer.totalOrders}건
            </span>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setCustomer(undefined)}>변경</Button>
          </div>
        ) : (
          <CustomerSearch slug={slug} onSelect={setCustomer} />
        )}
      </section>

      <section aria-label="② 도서" className={sectionClass}>
        <h2 className="font-semibold">② 도서</h2>
        <form onSubmit={find} className="flex flex-wrap gap-2">
          <label htmlFor="order-book-search" className="sr-only">바코드·도서 코드·ISBN·제목</label>
          <Input
            ref={search}
            id="order-book-search"
            className="min-w-0 flex-1 basis-56"
            value={text}
            maxLength={100}
            autoComplete="off"
            placeholder="바코드·도서 코드·ISBN·제목"
            onChange={(e) => setText(e.target.value)}
          />
          <ScanButton onIsbn={lookup} />
          <Button type="submit" variant="outline" className="min-h-11">담기</Button>
          <Button type="button" variant="outline" className="min-h-11" disabled={searching} onClick={() => searchYes24(text.trim() || missing)}>
            예스24 검색
          </Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => { setCandidates(undefined); setRegister({}); }}>
            직접 입력
          </Button>
        </form>
        {missing && !candidates && !register && (
          <p role="status" className="text-sm">‘{missing}’: 서점에 없는 책이에요. 예스24 검색이나 직접 입력으로 등록할 수 있어요.</p>
        )}
        {candidates && (
          candidates.length === 0 ? (
            <p role="status" className="text-sm">예스24에서 찾지 못했어요. 직접 입력해 주세요.</p>
          ) : (
            <ul aria-label="예스24 검색 결과" className="flex flex-col gap-1">
              {candidates.map((c) => (
                <li key={c.goodsNo}>
                  <button type="button" onClick={() => void chooseCandidate(c)} className="min-h-11 w-full rounded-lg border p-2 text-left text-sm hover:bg-muted">
                    <span className="font-medium">{c.title}</span>
                    <span className="block text-muted-foreground">
                      {[c.author, c.publisher, c.listPrice === null ? "" : formatWon(c.listPrice)].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
              <li className="text-xs text-muted-foreground">출처: 예스24</li>
            </ul>
          )
        )}
        {register && (
          <QuickRegister
            key={register.candidate?.goodsNo ?? register.isbn ?? "manual"}
            slug={slug}
            candidate={register.candidate}
            initialIsbn={register.isbn}
            onCreated={add}
            onCancel={() => setRegister(undefined)}
          />
        )}

        {lines.length > 0 && (
          <ul aria-label="주문 품목" className="flex flex-col gap-2">
            {lines.map((line) => (
              <li key={line.book.id} className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-3">
                <div className="min-w-0 basis-full md:basis-0 md:flex-1">
                  <p className="break-keep font-medium">{line.book.title}</p>
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <BookCode code={line.book.bookCode} variantLabel={line.book.variantLabel} />
                    <StockBadge onHand={line.book.onHand} available={line.book.available} safetyStock={line.book.safetyStock} />
                  </p>
                  {line.quantity > line.book.available && (
                    <p className="text-sm text-warn-foreground">가용 {line.book.available} · 등록하면 입고대기</p>
                  )}
                </div>
                <div className="flex items-center gap-1" role="group" aria-label={`${line.book.bookCode} 수량`}>
                  <Button type="button" variant="outline" className="size-11" aria-label="수량 줄이기" disabled={line.quantity <= 1} onClick={() => change(line.book.id, { quantity: line.quantity - 1 })}>−</Button>
                  <output className="w-8 text-center">{line.quantity}</output>
                  <Button type="button" variant="outline" className="size-11" aria-label="수량 늘리기" disabled={line.quantity >= 99} onClick={() => change(line.book.id, { quantity: line.quantity + 1 })}>+</Button>
                </div>
                <Field label="단가(원)" htmlFor={`price-${line.book.id}`} className="w-28">
                  <Input id={`price-${line.book.id}`} inputMode="numeric" value={line.unitPrice} onChange={(e) => change(line.book.id, { unitPrice: e.target.value.replace(/\D/g, "") })} />
                </Field>
                <Button type="button" variant="outline" className="size-11" aria-label={`${line.book.bookCode} 빼기`} onClick={() => setLines((c) => c.filter((l) => l.book.id !== line.book.id))}>
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-right text-sm">합계 {totalQty}권 · <strong className="text-base">{formatWon(total)}</strong></p>
      </section>

      <section aria-label="③ 접수" className={sectionClass}>
        <h2 className="font-semibold">③ 접수</h2>
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-medium">접수 경로</legend>
          <div className="flex flex-wrap gap-2">
            {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
              <label key={value} className="flex min-h-11 min-w-16 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm has-checked:bg-primary has-checked:text-primary-foreground">
                <input type="radio" name="channel" value={value} checked={channel === value} onChange={() => setChannel(value as OrderChannel)} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="담당자" htmlFor="order-assignee" className="max-w-60">
          <select id="order-assignee" className={selectClass} value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === myId ? " (나)" : ""}</option>)}
          </select>
        </Field>
        <Field label="메모" htmlFor="order-memo">
          <textarea id="order-memo" rows={3} maxLength={500} className={textareaClass} value={memo} onChange={(e) => setMemo(e.target.value)} />
        </Field>
      </section>

      <div className="flex justify-end gap-2">
        <Button asChild variant="outline" className="min-h-11"><Link href={`/s/${slug}/orders`}>취소</Link></Button>
        <Button type="button" className="min-h-11 min-w-32" disabled={pending} onClick={submit}>주문 등록</Button>
      </div>

      {choices.length > 0 && <BookPicker books={choices} onSelect={add} onClose={() => setChoices([])} />}
    </div>
  );
}
