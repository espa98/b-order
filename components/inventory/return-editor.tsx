"use client";

// K-09 매입처 반품 전표 등록 (대표)
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createSupplierReturn } from "@/app/actions/stock";
import { BookCode } from "@/components/book-code";
import { EmptyState } from "@/components/empty-state";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon } from "@/lib/format";
import { Field, formatDay, linkClass } from "./ui";

export type PendingItem = {
  movementId: string;
  qty: number;
  adjustedAt: string;
  bookCode: string;
  variantLabel: string | null;
  title: string;
  lastCost: number | null;
};

export function ReturnEditor({ slug, supplier, items, today, initialMovement }: {
  slug: string;
  supplier: { id: string; name: string };
  items: PendingItem[];
  today: string;
  initialMovement?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [returnedAt, setReturnedAt] = useState(today);
  const [memo, setMemo] = useState("");
  const [checked, setChecked] = useState(
    () => new Set(initialMovement ? [initialMovement] : items.map((i) => i.movementId)),
  );
  const [costs, setCosts] = useState<Record<string, string>>(
    () => Object.fromEntries(items.map((i) => [i.movementId, String(i.lastCost ?? "")])),
  );
  const [pending, start] = useTransition();

  const selected = items.filter((i) => checked.has(i.movementId));
  const totalQty = selected.reduce((sum, i) => sum + i.qty, 0);
  const total = selected.reduce((sum, i) => sum + i.qty * (Number(costs[i.movementId]) || 0), 0);

  function toggle(id: string) {
    setChecked((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await createSupplierReturn(slug, {
        supplierId: supplier.id,
        returnedAt,
        memo,
        items: selected.map((i) => ({
          movementId: i.movementId,
          qty: i.qty,
          unitCost: costs[i.movementId] === "" ? null : Number(costs[i.movementId]),
        })),
      });
      if (!result.ok) {
        toast("error", result.error);
        return router.refresh();
      }
      toast("success", "반품 전표를 만들었어요.");
      router.push(`/s/${slug}/supplier-returns?tab=slips`);
    });
  }

  if (items.length === 0) {
    return (
      <EmptyState
        message="이 매입처의 반품 처리 대기 건이 없어요"
        action={<Link href={`/s/${slug}/supplier-returns`} className={linkClass}>대기 목록 보기</Link>}
      />
    );
  }

  return (
    <form method="post" onSubmit={save} className="flex flex-col gap-3">
      <p className="rounded-lg bg-muted p-3 text-sm">재고는 조정 때 이미 빠졌어요. 이 전표는 반품 기록만 남깁니다.</p>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="반품일" htmlFor="return-date">
          <Input id="return-date" type="date" value={returnedAt} onChange={(e) => setReturnedAt(e.target.value)} />
        </Field>
        <Field label="메모" htmlFor="return-memo">
          <Input id="return-memo" value={memo} maxLength={500} onChange={(e) => setMemo(e.target.value)} />
        </Field>
      </div>
      <ul aria-label="반품 품목" className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.movementId} className="flex flex-wrap items-end justify-between gap-2 rounded-lg border bg-card p-3">
            <label className="flex min-h-11 min-w-0 items-center gap-3">
              <input type="checkbox" className="size-5 shrink-0" checked={checked.has(item.movementId)} onChange={() => toggle(item.movementId)} />
              <span className="min-w-0">
                <BookCode code={item.bookCode} variantLabel={item.variantLabel} />
                <span className="block break-keep">{item.title}</span>
                <span className="block text-sm text-muted-foreground">조정일 {formatDay(item.adjustedAt)} · 수량 {item.qty}</span>
              </span>
            </label>
            <Field label="반품 단가(원)" htmlFor={`cost-${item.movementId}`} className="w-32">
              <Input
                id={`cost-${item.movementId}`}
                inputMode="numeric"
                value={costs[item.movementId] ?? ""}
                onChange={(e) => setCosts((c) => ({ ...c, [item.movementId]: e.target.value.replace(/\D/g, "") }))}
              />
            </Field>
          </li>
        ))}
      </ul>
      <p className="text-sm font-medium">{supplier.name} · 합계 {totalQty}권 · {formatWon(total)}</p>
      <Button type="submit" className="min-h-11 md:w-48" disabled={pending || selected.length === 0}>반품 전표 저장</Button>
    </form>
  );
}
