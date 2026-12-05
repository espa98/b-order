"use client";

import { useTransition } from "react";
import { setSupportAccess } from "@/app/actions/store-admin";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";

export function SupportToggle({ slug, on }: { slug: string; on: boolean }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const set = (next: boolean) => start(async () => {
    const result = await setSupportAccess(slug, next);
    toast(result.ok ? "success" : "error", result.ok ? result.message : result.error);
  });
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" role="switch" className="size-5" checked={on} disabled={pending} onChange={(e) => set(e.target.checked)} />
        지원 접근 허용 (72시간)
      </label>
      {on && <Button variant="outline" className="min-h-11" disabled={pending} onClick={() => set(false)}>지금 끄기</Button>}
    </div>
  );
}
