"use client";

// O-03 상태 버튼(F-ORD-03 표)과 M-03~M-07
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelOrder, completeOrder, reserveOrder, returnSale, setOrderStatus } from "@/app/actions/orders";
import { BookCode } from "@/components/book-code";
import { Field, selectClass } from "@/components/inventory/ui";
import { useIdemKey } from "@/components/inventory/use-idem-key";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PresaleShortage } from "@/lib/errors";
import { formatWon } from "@/lib/format";
import { defaultAllocation, formatRate, needsLotChoice, type StockLot } from "@/lib/stock/lots";
import { CANCEL_REASONS, PAYMENT_LABELS, type OrderAction, type OrderStatusValue, type PaymentMethod } from "@/lib/orders/labels";
import { textareaClass } from "./customer-form";

export type ReturnableBook = {
  bookId: string;
  bookCode: string;
  title: string;
  unitPrice: number;
  /** 판매 수량 − 이미 반품한 수량 */
  remaining: number;
};

type Props = {
  slug: string;
  orderId: string;
  status: OrderStatusValue;
  actions: OrderAction[];
  fullyReserved: boolean;
  reservedQty: number;
  total: number;
  message: string;
  sale?: { id: string; refundable: number };
  returnable: ReturnableBook[];
  /** 주문 도서별 매입율별 재고 (완료할 때 매입율이 다르면 고른다) */
  saleLots: SaleLots[];
};

export type SaleLots = { bookId: string; bookCode: string; title: string; need: number; lots: StockLot[] };

const onlyDigits = (value: string) => value.replace(/\D/g, "");

export function OrderActions(props: Props) {
  const { slug, orderId, status, actions, fullyReserved } = props;
  const router = useRouter();
  const toast = useToast();
  const [modal, setModal] = useState<"complete" | "message" | "cancel" | "return">();
  const [pending, start] = useTransition();
  const close = () => setModal(undefined);

  const move = (to: "confirmed" | "awaiting_stock" | "ready") =>
    start(async () => {
      const result = await setOrderStatus(slug, orderId, to);
      if (!result.ok) toast("error", result.error);
      else {
        toast("success", "상태를 바꿨어요.");
        // 수령 준비가 끝나면 안내 문구를 바로 보여 준다 (UF-09)
        if (to === "ready") setModal("message");
      }
      router.refresh();
    });

  const reserve = () =>
    start(async () => {
      const result = await reserveOrder(slug, orderId);
      if (!result.ok) toast("error", result.error);
      else toast("success", result.shortage ? `${result.reserved}권 예약했어요. 아직 ${result.shortage}권이 부족해요.` : `${result.reserved}권 예약했어요.`);
      router.refresh();
    });

  const buttons: Record<OrderAction, React.ReactNode> = {
    confirm: <Button key="confirm" className="min-h-11" disabled={pending || !fullyReserved} onClick={() => move("confirmed")}>확인</Button>,
    await: <Button key="await" variant="outline" className="min-h-11" disabled={pending} onClick={() => move("awaiting_stock")}>입고대기</Button>,
    reserve: <Button key="reserve" variant="outline" className="min-h-11" disabled={pending} onClick={reserve}>재고 예약 시도</Button>,
    ready: <Button key="ready" variant={status === "confirmed" ? "default" : "outline"} className="min-h-11" disabled={pending || !fullyReserved} onClick={() => move("ready")}>수령가능으로</Button>,
    complete: (
      <Button key="complete" variant={status === "ready" ? "default" : "outline"} className="min-h-11" disabled={pending} onClick={() => setModal("complete")}>
        {status === "awaiting_stock" ? "완료 (입고 전 판매)" : "완료"}
      </Button>
    ),
    message: <Button key="message" variant="outline" className="min-h-11" onClick={() => setModal("message")}>수령 안내 문구</Button>,
    cancel: <Button key="cancel" variant="outline" className="min-h-11 text-destructive" onClick={() => setModal("cancel")}>주문 취소</Button>,
    return: <Button key="return" variant="outline" className="min-h-11" disabled={props.returnable.every((b) => b.remaining === 0)} onClick={() => setModal("return")}>반품</Button>,
  };

  return (
    <>
      {actions.length > 0 && <div role="group" aria-label="주문 처리" className="flex flex-wrap gap-2">{actions.map((a) => buttons[a])}</div>}
      {modal === "complete" && <CompleteDialog {...props} onClose={close} />}
      {modal === "message" && <MessageDialog message={props.message} onClose={close} />}
      {modal === "cancel" && <CancelDialog {...props} onClose={close} />}
      {modal === "return" && <ReturnDialog {...props} onClose={close} />}
    </>
  );
}

/** M-04 완료 → 부족하면 M-03 입고 전 판매 확인. 매입율이 다른 재고가 있는 도서는 매입율별 수량을 고른다. */
function CompleteDialog({ slug, orderId, total, saleLots, onClose }: Props & { onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [method, setMethod] = useState<PaymentMethod>("card");
  const [paid, setPaid] = useState(String(total));
  const [shortages, setShortages] = useState<{ message: string; books: PresaleShortage[] }>();
  const [pending, start] = useTransition();
  const choosing = saleLots.filter((b) => needsLotChoice(b.lots));
  // 도서별 { 로트 id: 수량 문자열 }
  const [picks, setPicks] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(choosing.map((b) => [
      b.bookId,
      Object.fromEntries(Object.entries(defaultAllocation(b.lots, b.need)).map(([id, qty]) => [id, String(qty)])),
    ])));
  const picked = (bookId: string) => Object.values(picks[bookId] ?? {}).reduce((sum, v) => sum + (Number(v) || 0), 0);
  const lotsInvalid = choosing.some((b) => picked(b.bookId) !== b.need);

  const complete = (allowNegative: boolean) =>
    start(async () => {
      const lots = choosing.flatMap((b) =>
        Object.entries(picks[b.bookId]).filter(([, v]) => Number(v) > 0).map(([lotId, v]) => ({ bookId: b.bookId, lotId, qty: Number(v) })));
      const result = await completeOrder(slug, { orderId, paymentMethod: method, paidAmount: Number(paid || 0), allowNegative, lots });
      if (!result.ok) {
        if (result.shortages && !allowNegative) return setShortages({ message: result.error, books: result.shortages });
        toast("error", result.error);
      } else toast("success", "판매가 완료됐어요.");
      router.refresh();
      onClose();
    });

  if (shortages) {
    return (
      <Modal title="입고 전 판매 확인" description={shortages.message} onClose={onClose}>
        <ul className="flex flex-col gap-1 text-sm">
          {shortages.books.map((b) => (
            <li key={b.book_id}>
              <BookCode code={b.book_code} /> {b.title}: 보유 {b.on_hand} → {b.after}
              {b.reserved_others > 0 && ` (다른 주문 예약 ${b.reserved_others}권)`}
            </li>
          ))}
        </ul>
        {shortages.books.some((b) => b.after < 0) && <p className="text-sm">입고를 등록하면 자동으로 채워집니다.</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>그만두기</Button>
          <Button type="button" className="min-h-11" disabled={pending || lotsInvalid} onClick={() => complete(true)}>그래도 판매</Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="주문 완료" description={`주문 금액 ${formatWon(total)}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); complete(false); }} className="flex flex-col gap-3">
        <Field label="결제 수단" htmlFor="pay-method">
          <select id="pay-method" className={selectClass} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {Object.entries(PAYMENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <Field label="받은 금액(원)" htmlFor="pay-amount">
          <Input id="pay-amount" inputMode="numeric" value={paid} onChange={(e) => setPaid(onlyDigits(e.target.value))} />
        </Field>
        {choosing.map((b) => (
          <fieldset key={b.bookId} className="flex flex-col gap-2 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium"><BookCode code={b.bookCode} /> {b.title} · 매입율별 판매 수량</legend>
            {b.lots.map((l) => {
              const value = picks[b.bookId][l.id] ?? "0";
              const after = l.qty - (Number(value) || 0);
              return (
                <div key={l.id} className="grid grid-cols-[1fr_5rem] items-center gap-2">
                  <label htmlFor={`lot-${l.id}`} className="text-sm">
                    {formatRate(l.rate)} · 보유 {l.qty}
                    {after < 0 && <span className="text-destructive"> → {after}</span>}
                  </label>
                  <Input
                    id={`lot-${l.id}`}
                    inputMode="numeric"
                    value={value}
                    onChange={(e) => setPicks((current) => ({ ...current, [b.bookId]: { ...current[b.bookId], [l.id]: onlyDigits(e.target.value) } }))}
                  />
                </div>
              );
            })}
            <p role="status" className={picked(b.bookId) === b.need ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
              고른 수량 {picked(b.bookId)} / 주문 수량 {b.need}
            </p>
          </fieldset>
        ))}
        <p className="text-sm text-muted-foreground">결제 처리는 하지 않고 기록만 남겨요.</p>
        <Button type="submit" className="min-h-11" disabled={pending || lotsInvalid}>판매 완료</Button>
      </form>
    </Modal>
  );
}

/** M-06 수령 안내 문구: 발송은 직원이 직접 */
function MessageDialog({ message, onClose }: { message: string; onClose: () => void }) {
  const toast = useToast();
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      toast("success", "안내 문구를 복사했어요.");
    } catch {
      toast("error", "복사하지 못했어요. 문구를 길게 눌러 복사해 주세요.");
    }
  }
  return (
    <Modal title="수령 안내 문구" description="문자·메신저에 붙여 넣어 직접 보내 주세요." onClose={onClose}>
      <textarea aria-label="안내 문구" readOnly rows={5} value={message} className={textareaClass} />
      <Button type="button" className="min-h-11" onClick={copy}>복사</Button>
    </Modal>
  );
}

/** M-07 취소 확인 */
function CancelDialog({ slug, orderId, reservedQty, onClose }: Props & { onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [memo, setMemo] = useState("");
  const [pending, start] = useTransition();
  const invalid = !reason || (reason === "기타" && !memo.trim());

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await cancelOrder(slug, { orderId, reason: memo.trim() ? `${reason}: ${memo.trim()}` : reason });
      if (!result.ok) toast("error", result.error);
      else toast("success", "주문을 취소했어요.");
      router.refresh();
      onClose();
    });
  }

  const description = reservedQty
    ? `이 주문을 취소할까요? 예약된 ${reservedQty}권은 다시 판매 가능해져요.`
    : "이 주문을 취소할까요?";

  return (
    <Modal title="주문 취소" description={description} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="취소 사유" htmlFor="cancel-reason">
          <select id="cancel-reason" className={selectClass} value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">선택</option>
            {CANCEL_REASONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </Field>
        <Field label={reason === "기타" ? "메모 (필수)" : "메모"} htmlFor="cancel-memo">
          <Input id="cancel-memo" value={memo} maxLength={400} onChange={(e) => setMemo(e.target.value)} />
        </Field>
        <Button type="submit" className="min-h-11 bg-destructive text-white hover:bg-destructive/90" disabled={pending || invalid}>취소 확정</Button>
      </form>
    </Modal>
  );
}

/** M-05 판매 반품 (대표) */
function ReturnDialog({ slug, sale, returnable, onClose }: Props & { onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const books = returnable.filter((b) => b.remaining > 0);
  const [rows, setRows] = useState(() => Object.fromEntries(books.map((b) => [b.bookId, { quantity: "0", restock: "0" }])));
  /** null이면 자동 계산(수량 × 단가) */
  const [refund, setRefund] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const idemKey = useIdemKey();

  const items = books
    .map((b) => ({ bookId: b.bookId, quantity: Number(rows[b.bookId].quantity || 0), restockQty: Number(rows[b.bookId].restock || 0) }))
    .filter((i) => i.quantity > 0);
  const suggested = Math.min(
    books.reduce((sum, b) => sum + Number(rows[b.bookId].quantity || 0) * b.unitPrice, 0),
    sale?.refundable ?? 0,
  );
  const refundValue = refund ?? String(suggested);
  const invalid =
    items.length === 0 || !reason.trim() ||
    books.some((b) => Number(rows[b.bookId].quantity || 0) > b.remaining || Number(rows[b.bookId].restock || 0) > Number(rows[b.bookId].quantity || 0));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const values = { saleId: sale!.id, refundAmount: Number(refundValue || 0), reason, items };
      const result = await returnSale(slug, { ...values, idemKey: idemKey(values) });
      if (!result.ok) return toast("error", result.error);
      toast("success", "반품을 기록했어요.");
      router.refresh();
      onClose();
    });
  }

  return (
    <Modal title="판매 반품" description="다시 팔 수 있는 책만 재입고 수량에 넣어 주세요." onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {books.map((b) => (
          <fieldset key={b.bookId} className="flex flex-col gap-2 rounded-lg border bg-card p-3">
            <legend className="px-1 text-sm"><BookCode code={b.bookCode} /> {b.title} (최대 {b.remaining}권)</legend>
            <div className="flex gap-2">
              <Field label="반품 수량" htmlFor={`ret-${b.bookId}`} className="flex-1">
                <Input
                  id={`ret-${b.bookId}`}
                  inputMode="numeric"
                  value={rows[b.bookId].quantity}
                  // 재입고 수량은 반품 수량을 따라간다(파손분만 줄인다)
                  onChange={(e) => {
                    const quantity = onlyDigits(e.target.value);
                    setRows((r) => ({ ...r, [b.bookId]: { quantity, restock: quantity } }));
                  }}
                />
              </Field>
              <Field label="재입고 수량" htmlFor={`restock-${b.bookId}`} className="flex-1">
                <Input
                  id={`restock-${b.bookId}`}
                  inputMode="numeric"
                  value={rows[b.bookId].restock}
                  onChange={(e) => setRows((r) => ({ ...r, [b.bookId]: { ...r[b.bookId], restock: onlyDigits(e.target.value) } }))}
                />
              </Field>
            </div>
          </fieldset>
        ))}
        <Field label="환불 금액(원)" htmlFor="refund">
          <Input id="refund" inputMode="numeric" value={refundValue} onChange={(e) => setRefund(onlyDigits(e.target.value))} />
        </Field>
        <Field label="반품 사유" htmlFor="return-reason">
          <Input id="return-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <Button type="submit" className="min-h-11" disabled={pending || invalid}>반품 저장</Button>
      </form>
    </Modal>
  );
}
