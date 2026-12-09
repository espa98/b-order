"use client";

import { X } from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { ERROR_VISIBLE_MS } from "@/lib/ui-timing";
import { cn } from "@/lib/utils";

type Toast = { id: number; kind: "success" | "error"; text: string };
type ShowToast = (kind: Toast["kind"], text: string) => void;

const ToastContext = createContext<ShowToast>(() => {});
export const useToast = () => useContext(ToastContext);

/** 성공은 3초, 실패는 10초 뒤 사라진다. 닫기를 누르거나 다음 작업이 성공해도 사라진다 (화면구조 4장). */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const show = useCallback<ShowToast>(
    (kind, text) => {
      const id = ++nextId.current;
      // 정상 작업이 끝나면 앞의 오류 알림은 치운다
      setToasts((list) => [...(kind === "success" ? list.filter((t) => t.kind !== "error") : list), { id, kind, text }]);
      setTimeout(() => dismiss(id), kind === "success" ? 3000 : ERROR_VISIBLE_MS);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* 빈 자리는 클릭이 통과해야 한다(실패 토스트는 닫을 때까지 남는다) */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col items-end gap-2 md:bottom-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex max-w-sm items-center gap-2 rounded-lg border bg-popover py-1 pr-1 pl-3 text-sm shadow-md",
              t.kind === "error" && "border-destructive text-destructive",
            )}
          >
            <span>{t.text}</span>
            <button type="button" aria-label="알림 닫기" className="flex size-11 items-center justify-center" onClick={() => dismiss(t.id)}>
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
