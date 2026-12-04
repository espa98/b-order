"use client";

// 고객 검색 + M-02 고객 선택·생성
import { useState, useTransition } from "react";
import { searchCustomers } from "@/app/actions/orders";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { maskPhone } from "@/lib/format";
import { EMPTY_CUSTOMER } from "@/lib/orders/schemas";
import type { CustomerHit } from "@/lib/orders/queries";
import { CustomerForm } from "./customer-form";

export function CustomerSearch({ slug, onSelect, label = "전화번호·이름 검색", exclude, allowCreate = true }: {
  slug: string;
  onSelect: (customer: CustomerHit) => void;
  label?: string;
  exclude?: string;
  allowCreate?: boolean;
}) {
  const [text, setText] = useState("");
  const [hits, setHits] = useState<CustomerHit[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [pending, start] = useTransition();

  const search = () =>
    start(async () => {
      const value = text.trim();
      if (!value) return setHits(null);
      setHits((await searchCustomers(slug, value)).filter((c) => c.id !== exclude));
    });

  const choose = (customer: CustomerHit) => {
    setHits(null);
    setText("");
    setCreating(false);
    onSelect(customer);
  };
  // 입력한 값이 번호처럼 보이면 연락처 칸에, 아니면 이름 칸에 미리 넣는다
  const typed = text.trim();
  const isPhone = /^[\d\s-]+$/.test(typed);

  return (
    <div className="flex flex-col gap-2">
      <form onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); search(); }} className="flex gap-2">
        <label htmlFor="customer-search" className="sr-only">{label}</label>
        <Input id="customer-search" value={text} placeholder={label} maxLength={50} autoComplete="off" onChange={(e) => setText(e.target.value)} />
        <Button type="submit" variant="outline" className="min-h-11 shrink-0" disabled={pending}>찾기</Button>
        {allowCreate && (
          <Button type="button" variant="outline" className="min-h-11 shrink-0" onClick={() => setCreating(true)}>+ 새 고객</Button>
        )}
      </form>
      {hits && (
        hits.length === 0 ? (
          <p role="status" className="text-sm">일치하는 고객이 없어요.</p>
        ) : (
          <ul aria-label="고객 검색 결과" className="flex flex-col gap-1">
            {hits.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => choose(c)} className="min-h-11 w-full rounded-lg border p-2 text-left text-sm hover:bg-muted">
                  <span className="font-medium">{c.name}</span>{" "}
                  <span className="text-muted-foreground">{c.maskedPhone} · 누적 주문 {c.totalOrders}건</span>
                </button>
              </li>
            ))}
          </ul>
        )
      )}
      {creating && (
        <Modal title="새 고객" description="이름과 연락처만 넣으면 돼요." onClose={() => setCreating(false)}>
          <CustomerForm
            slug={slug}
            quick
            values={{ ...EMPTY_CUSTOMER, name: isPhone ? "" : typed, phone: isPhone ? typed : "" }}
            onSaved={(c) => choose({ id: c.id, name: c.name, maskedPhone: maskPhone(c.phone), totalOrders: 0, lastOrderAt: null })}
            // 중복이면 그 고객을 바로 고른다
            onDuplicate={(c) => choose({ id: c.id, name: c.name, maskedPhone: maskPhone(c.phone), totalOrders: 0, lastOrderAt: null })}
          />
        </Modal>
      )}
    </div>
  );
}
