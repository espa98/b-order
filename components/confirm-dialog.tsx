"use client";

import { AlertDialog } from "radix-ui";
import { Button } from "@/components/ui/button";

/** M-07 확인 모달. description에는 무엇이 바뀌는지 한 문장. 위험 작업은 danger. */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel = "확인",
  danger = false,
  onConfirm,
}: {
  trigger: React.ReactNode;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-popover p-4 shadow-lg">
          <AlertDialog.Title className="font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-sm text-muted-foreground">{description}</AlertDialog.Description>
          <div className="mt-4 flex justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button variant="outline" className="min-h-11 min-w-20">취소</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button className={danger ? "min-h-11 min-w-20 bg-destructive text-white hover:bg-destructive/90" : "min-h-11 min-w-20"} onClick={onConfirm}>
                {confirmLabel}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
