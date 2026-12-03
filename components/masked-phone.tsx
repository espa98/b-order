"use client";

import { Copy } from "lucide-react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { maskPhone } from "@/lib/format";

/** 목록: 가림. 상세(full): 전체 + 복사 (C-08). 목록에는 서버에서 가린 값을 넘기는 것이 좋다. */
export function MaskedPhone({ phone, full = false }: { phone: string; full?: boolean }) {
  const toast = useToast();
  if (!full) return <span>{maskPhone(phone)}</span>;

  async function copy() {
    try {
      await navigator.clipboard.writeText(phone);
      toast("success", "연락처를 복사했어요.");
    } catch {
      toast("error", "복사하지 못했어요.");
    }
  }

  return (
    <span className="inline-flex items-center gap-1">
      <span>{phone}</span>
      <Button type="button" variant="ghost" className="size-11" aria-label="연락처 복사" onClick={copy}>
        <Copy />
      </Button>
    </span>
  );
}
