"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";

/**
 * 공통 모달 껍데기(등록·수정·선택 창). 초점 가두기는 Radix가 한다.
 * 입력 중인 값을 잃지 않게 바깥 클릭·Esc로는 닫지 않는다: 창 안의 닫기(X)·저장 등 버튼으로만 닫힌다.
 */
export function Modal({ title, description, onClose, children }: {
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  // Radix는 Dialog.Trigger 없이 열면 원래 위치로 초점을 돌려주지 않는다. 열 때 위치를 기억한다.
  const [opener] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener?.focus();
          }}
          // data-autofocus가 있으면 거기에 초점
          onOpenAutoFocus={(event) => {
            const target = (event.currentTarget as HTMLElement).querySelector<HTMLElement>("[data-autofocus]");
            if (!target) return;
            event.preventDefault();
            target.focus();
          }}
          className="fixed top-1/2 left-1/2 z-40 flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-y-auto rounded-xl border bg-popover p-4 shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="font-semibold">{title}</Dialog.Title>
            <Dialog.Close aria-label="닫기" className="flex size-11 shrink-0 items-center justify-center">
              <X aria-hidden className="size-5" />
            </Dialog.Close>
          </div>
          {description && <Dialog.Description className="text-sm text-muted-foreground">{description}</Dialog.Description>}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
