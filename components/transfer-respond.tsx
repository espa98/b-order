"use client";

import { useState, useTransition } from "react";
import { respondTransfer } from "@/app/actions/store-admin";
import { FormField } from "@/components/form-field";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";

export function TransferRespond({ slug, transferId, fromName }: { slug: string; transferId: string; fromName: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const toast = useToast();

  const respond = (accept: boolean) =>
    start(async () => {
      setError(undefined);
      const result = await respondTransfer(slug, transferId, accept, password);
      if (!result.ok) return setError(result.error);
      toast("success", result.message);
      setOpen(false);
    });

  return (
    <div role="region" aria-label="대표 양도 요청" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warn-border bg-warn/50 px-3 py-2 text-sm text-warn-foreground">
      <p>{fromName} 대표가 대표 권한을 넘기려고 해요</p>
      <Button className="min-h-11" onClick={() => setOpen(true)}>확인하기</Button>
      {open && (
        <Modal title="대표 권한 받기" description="수락하면 내가 이 서점의 대표가 되고, 지금 대표는 직원이 돼요. 설정·직원·매입처 반품·감사 이력은 새 대표만 쓸 수 있어요." onClose={() => setOpen(false)}>
          <form method="post" noValidate className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); respond(true); }}>
            <FormField label="비밀번호" name="transfer-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => respond(false)}>거절</Button>
              <Button type="submit" className="min-h-11" disabled={pending || !password}>수락</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
