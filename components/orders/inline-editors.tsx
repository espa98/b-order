"use client";

// O-03의 인라인 편집: 담당자, 품목 발주 정보
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setAssignee, setPurchaseInfo } from "@/app/actions/orders";
import { Field, selectClass } from "@/components/inventory/ui";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AssigneeSelect({ slug, orderId, members, value }: {
  slug: string;
  orderId: string;
  members: { id: string; name: string }[];
  value: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <label className="inline-flex items-center gap-1 text-sm">
      담당
      <select
        key={value}
        defaultValue={value}
        disabled={pending}
        className="min-h-11 rounded-lg border bg-background px-2 text-base"
        onChange={(e) => {
          const next = e.target.value;
          start(async () => {
            const result = await setAssignee(slug, orderId, next);
            if (!result.ok) toast("error", result.error);
            else toast("success", "담당자를 바꿨어요.");
            router.refresh();
          });
        }}
      >
        {!members.some((m) => m.id === value) && <option value={value}>-</option>}
        {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </label>
  );
}

export function PurchaseEditor({ slug, itemId, suppliers, initial }: {
  slug: string;
  itemId: string;
  suppliers: { id: string; name: string }[];
  initial: { supplierId: string; orderedAt: string; expectedAt: string; memo: string };
}) {
  const router = useRouter();
  const toast = useToast();
  const [values, setValues] = useState(initial);
  const [pending, start] = useTransition();
  const set = (key: keyof typeof initial) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  function save(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await setPurchaseInfo(slug, { itemId, ...values });
      if (!result.ok) return toast("error", result.error);
      toast("success", "발주 정보를 저장했어요.");
      router.refresh();
    });
  }

  return (
    <form onSubmit={save} aria-label="발주 정보" className="grid items-end gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]">
      <Field label="매입처" htmlFor={`po-supplier-${itemId}`}>
        <select id={`po-supplier-${itemId}`} className={selectClass} value={values.supplierId} onChange={set("supplierId")}>
          <option value="">선택 안 함</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
      <Field label="발주일" htmlFor={`po-ordered-${itemId}`}>
        <Input id={`po-ordered-${itemId}`} type="date" value={values.orderedAt} onChange={set("orderedAt")} />
      </Field>
      <Field label="예상 입고일" htmlFor={`po-expected-${itemId}`}>
        <Input id={`po-expected-${itemId}`} type="date" value={values.expectedAt} onChange={set("expectedAt")} />
      </Field>
      <Field label="발주 메모" htmlFor={`po-memo-${itemId}`}>
        <Input id={`po-memo-${itemId}`} value={values.memo} maxLength={500} onChange={set("memo")} />
      </Field>
      <Button type="submit" variant="outline" className="min-h-11" disabled={pending}>발주 저장</Button>
    </form>
  );
}
