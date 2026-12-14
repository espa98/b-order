"use client";

// K-16 발주서 상세의 확정·취소
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelPurchaseOrder, confirmPurchaseOrder } from "@/app/actions/purchase";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field } from "@/components/inventory/ui";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ConfirmPoButton({ slug, poId }: { slug: string; poId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const result = await confirmPurchaseOrder(slug, poId);
      if (!result.ok) return toast("error", result.error);
      toast("success", "발주를 확정했어요.");
      router.refresh();
    });
  return (
    <ConfirmDialog
      title="발주를 확정할까요?"
      description="확정하면 발주서를 고칠 수 없어요."
      confirmLabel="확정"
      onConfirm={run}
      trigger={<Button type="button" className="min-h-11" disabled={pending}>발주 확정</Button>}
    />
  );
}

export function CancelPoButton({ slug, poId }: { slug: string; poId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await cancelPurchaseOrder(slug, poId, reason);
      if (!result.ok) return toast("error", result.error);
      toast("success", "발주를 취소했어요.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(true)}>발주 취소</Button>
      {open && (
        <Modal title="발주 취소" description="취소한 발주서는 되살릴 수 없어요." onClose={() => setOpen(false)}>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <Field label="취소 사유 (필수)" htmlFor="po-cancel-reason">
              <Input id="po-cancel-reason" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <Button type="submit" className="min-h-11" disabled={pending || !reason.trim()}>발주 취소</Button>
          </form>
        </Modal>
      )}
    </>
  );
}
