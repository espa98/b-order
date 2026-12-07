"use client";

// C-02의 클라이언트 조각: 정보 수정, 병합(대표)
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { mergeCustomers } from "@/app/actions/customers";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import type { CustomerHit } from "@/lib/orders/queries";
import type { CustomerValues } from "@/lib/orders/schemas";
import { CustomerForm } from "./customer-form";
import { CustomerSearch } from "./customer-picker";

export function EditCustomer({ slug, customerId, values, genres }: {
  slug: string;
  customerId: string;
  values: CustomerValues;
  genres: string[];
}) {
  const router = useRouter();
  return <CustomerForm slug={slug} customerId={customerId} values={values} genres={genres} onSaved={() => router.refresh()} />;
}

export function MergeButton({ slug, current }: { slug: string; current: { id: string; name: string; phone: string } }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState<CustomerHit>();
  const [keep, setKeep] = useState(current.id);
  const [pending, start] = useTransition();
  const close = () => {
    setOpen(false);
    setOther(undefined);
    setKeep(current.id);
  };

  function merge() {
    const from = keep === current.id ? other!.id : current.id;
    start(async () => {
      const result = await mergeCustomers(slug, from, keep);
      if (!result.ok) return toast("error", result.error);
      toast("success", "고객을 병합했어요.");
      close();
      router.push(`/s/${slug}/customers/${keep}`);
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" variant="outline" className="min-h-11 w-fit" onClick={() => setOpen(true)}>병합</Button>
      {open && (
        <Modal title="고객 병합" description="같은 손님의 기록을 하나로 합쳐요. 되돌릴 수 없어요." onClose={close}>
          {!other ? (
            <CustomerSearch slug={slug} label="합칠 고객 검색" exclude={current.id} allowCreate={false} onSelect={setOther} />
          ) : (
            <>
              <fieldset className="flex flex-col gap-1">
                <legend className="text-sm font-medium">남길 고객</legend>
                {[
                  { id: current.id, label: `${current.name} ${current.phone}` },
                  { id: other.id, label: `${other.name} ${other.maskedPhone}` },
                ].map((c) => (
                  <label key={c.id} className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="radio" name="keep" className="size-5" checked={keep === c.id} onChange={() => setKeep(c.id)} />
                    {c.label}
                  </label>
                ))}
              </fieldset>
              <p className="text-sm">다른 고객의 주문과 입고 안내가 남길 고객에게 옮겨집니다.</p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" className="min-h-11" onClick={close}>취소</Button>
                <Button type="button" className="min-h-11 bg-destructive text-white hover:bg-destructive/90" disabled={pending} onClick={merge}>병합하기</Button>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
