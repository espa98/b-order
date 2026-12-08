"use client";

// K-10 입고 전표 취소 (대표). 재고를 되돌리고, 취소한 뒤 같은 내용으로 다시 등록할 수 있다.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelReceipt } from "@/app/actions/stock";
import { BookCode } from "@/components/book-code";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { wNeg } from "@/lib/stock/messages";
import { Field } from "./ui";

/** 취소하면 도서 보유가 onHand → onHand − qty */
export type CancelPreview = { bookId: string; bookCode: string; title: string; qty: number; onHand: number };

export function CancelReceiptButton({ slug, receiptId, preview }: { slug: string; receiptId: string; preview: CancelPreview[] }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const negative = preview.filter((p) => p.onHand - p.qty < 0);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await cancelReceipt(slug, { receiptId, reason });
      if (!result.ok) return toast("error", result.error);
      toast("success", "전표를 취소했어요. 재고를 되돌렸어요.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(true)}>전표 취소</Button>
      {open && (
        <Modal title="입고 전표 취소" description="이 전표로 늘어난 재고를 되돌려요. 취소한 전표는 되살릴 수 없고, 같은 내용으로 다시 등록할 수 있어요." onClose={() => setOpen(false)}>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <ul aria-label="취소 후 보유" className="flex flex-col gap-1 text-sm">
              {preview.map((p) => (
                <li key={p.bookId} className={p.onHand - p.qty < 0 ? "text-destructive" : undefined}>
                  <BookCode code={p.bookCode} /> {p.title}: 보유 {p.onHand} → {p.onHand - p.qty}
                </li>
              ))}
            </ul>
            {negative.length > 0 && (
              <p role="alert" className="text-sm text-destructive">
                {negative.map((p) => `${p.bookCode} ${wNeg(p.onHand - p.qty)}`).join(" ")}
              </p>
            )}
            <Field label="취소 사유 (필수)" htmlFor="cancel-reason">
              <Input id="cancel-reason" value={reason} maxLength={200} placeholder="예: 매입율 잘못 입력" onChange={(e) => setReason(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(false)}>그만두기</Button>
              <Button type="submit" className="min-h-11" disabled={pending || !reason.trim()}>전표 취소</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
