"use client";

// K-06 재고 조정 (대표)
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { adjustStock } from "@/app/actions/stock";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ADJUST_REASONS, wNeg } from "@/lib/stock/messages";
import { Field, selectClass } from "./ui";
import { useIdemKey } from "./use-idem-key";

type Reason = keyof typeof ADJUST_REASONS;

export function AdjustButton(props: {
  slug: string;
  book: { id: string; label: string; onHand: number; defaultSupplierId: string | null };
  suppliers: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(true)}>재고 조정</Button>
      {open && <AdjustDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function AdjustDialog({ slug, book, suppliers, onClose }: Parameters<typeof AdjustButton>[0] & { onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState<Reason>("stock_count");
  const [supplierId, setSupplierId] = useState(book.defaultSupplierId ?? "");
  const [memo, setMemo] = useState("");
  const [returnMovement, setReturnMovement] = useState("");
  const [pending, start] = useTransition();
  const idemKey = useIdemKey();
  // 매입처는 저장 뒤 화면이 갱신돼도 고른 값을 써야 한다
  const savedSupplier = useRef("");

  const amount = /^[+-]?\d+$/.test(delta) ? Number(delta) : 0;
  const after = book.onHand + amount;
  const isReturn = reason === "supplier_return";
  const invalid = amount === 0 || (isReturn && (amount > 0 || !supplierId)) || (reason === "other" && !memo.trim());

  const step = (by: number) => setDelta(String(amount + by));

  function save(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const values = { bookId: book.id, delta: amount, reason, supplierId: isReturn ? supplierId : "", memo };
      const result = await adjustStock(slug, { ...values, idemKey: idemKey(values) });
      if (!result.ok) return toast("error", result.error);
      toast("success", `재고를 조정했어요. 보유 ${result.onHand}`);
      router.refresh();
      if (!isReturn) return onClose();
      savedSupplier.current = supplierId;
      setReturnMovement(result.movementId);
    });
  }

  if (returnMovement) {
    return (
      <Modal title="반품 전표를 지금 만들까요?" description="나중에 만들면 '반품 처리 대기'에 남아요." onClose={onClose}>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>나중에</Button>
          <Button
            type="button"
            className="min-h-11"
            onClick={() => router.push(`/s/${slug}/supplier-returns/new?supplier=${savedSupplier.current}&movement=${returnMovement}`)}
          >
            지금 만들기
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="재고 조정" description={`${book.label} · 현재 보유 ${book.onHand}`} onClose={onClose}>
      <form method="post" onSubmit={save} className="flex flex-col gap-3">
        <Field label="증감 수량 (+/−)" htmlFor="adjust-delta">
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="size-11" aria-label="1 줄이기" onClick={() => step(-1)}>−</Button>
            <Input id="adjust-delta" value={delta} inputMode="text" placeholder="예: -2" onChange={(e) => setDelta(e.target.value.trim())} />
            <Button type="button" variant="outline" className="size-11" aria-label="1 늘리기" onClick={() => step(1)}>+</Button>
          </div>
        </Field>
        <Field label="사유" htmlFor="adjust-reason">
          <select id="adjust-reason" className={selectClass} value={reason} onChange={(e) => setReason(e.target.value as Reason)}>
            {Object.entries(ADJUST_REASONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        {isReturn && (
          <Field label="매입처" htmlFor="adjust-supplier">
            <select id="adjust-supplier" className={selectClass} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">선택</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        )}
        {isReturn && amount > 0 && <p role="alert" className="text-sm text-destructive">매입처 반품은 감소만 가능해요.</p>}
        <Field label={reason === "other" ? "메모 (필수)" : "메모"} htmlFor="adjust-memo">
          <Input id="adjust-memo" value={memo} maxLength={500} onChange={(e) => setMemo(e.target.value)} />
        </Field>
        <p role="status" className="text-sm">보유 {book.onHand} → {after}</p>
        {amount !== 0 && after < 0 && <p role="alert" className="text-sm text-destructive">{wNeg(after)}</p>}
        <Button type="submit" className="min-h-11" disabled={pending || invalid}>조정 저장</Button>
      </form>
    </Modal>
  );
}
