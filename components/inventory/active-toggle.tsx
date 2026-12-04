"use client";

import { useTransition } from "react";
import { setBookActive, setSupplierActive } from "@/app/actions/stock";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";

/** 도서·매입처 비활성화/다시 사용 (M-07 확인) */
export function ActiveToggle({ slug, kind, id, name, active, warning = "" }: {
  slug: string;
  kind: "book" | "supplier";
  id: string;
  name: string;
  active: boolean;
  warning?: string;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const label = active ? "비활성화" : "다시 사용";
  const description = active
    ? `${warning}${name}을(를) 목록과 검색에서 숨겨요. 이력은 남아요.`
    : `${name}을(를) 다시 목록에 보여요.`;
  const run = () =>
    start(async () => {
      const set = kind === "book" ? setBookActive : setSupplierActive;
      const result = await set(slug, id, !active);
      if (result.ok) toast("success", `${label}했어요.`);
      else toast("error", result.error);
    });

  return (
    <ConfirmDialog
      title={`${label}할까요?`}
      description={description}
      confirmLabel={label}
      danger={active}
      onConfirm={run}
      trigger={<Button type="button" variant="outline" className="min-h-11" disabled={pending}>{label}</Button>}
    />
  );
}
