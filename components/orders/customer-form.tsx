"use client";

// 고객 등록·수정 (F-CUST-01). C-01 등록, C-02 수정, M-02 즉석 생성이 함께 쓴다.
import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { saveCustomer } from "@/app/actions/customers";
import { FormField } from "@/components/form-field";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { customerSchema, EMPTY_CUSTOMER, type CustomerValues } from "@/lib/orders/schemas";

export const textareaClass =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export function CustomerForm({ slug, customerId, values = EMPTY_CUSTOMER, genres = [], quick = false, onSaved, onDuplicate }: {
  slug: string;
  customerId?: string;
  values?: CustomerValues;
  genres?: string[];
  /** M-02: 이름·연락처만 */
  quick?: boolean;
  onSaved: (customer: { id: string; name: string; phone: string }) => void;
  onDuplicate?: (customer: { id: string; name: string; phone: string }) => void;
}) {
  const toast = useToast();
  const { register, handleSubmit, formState: { errors } } = useForm<CustomerValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: values,
  });
  const [pending, start] = useTransition();
  const [duplicate, setDuplicate] = useState<{ id: string; name: string; phone: string }>();

  const submit = handleSubmit((parsed) =>
    start(async () => {
      setDuplicate(undefined);
      const result = await saveCustomer(slug, parsed, customerId);
      if (!result.ok) {
        if (result.duplicate) return setDuplicate({ ...result.duplicate, phone: parsed.phone });
        return toast("error", result.error);
      }
      toast("success", "고객 정보를 저장했어요.");
      onSaved({ id: result.id, name: parsed.name, phone: parsed.phone });
    }),
  );

  return (
    // 다른 폼 안의 모달에서 열려도 바깥 폼이 제출되지 않게 한다
    <form noValidate method="post" className="flex w-full max-w-xl flex-col gap-3" onSubmit={(e) => { e.stopPropagation(); void submit(e); }}>
      <FormField label="이름" autoComplete="off" error={errors.name?.message} {...register("name")} />
      <FormField label="연락처" type="tel" autoComplete="off" error={errors.phone?.message} {...register("phone")} />
      {!quick && (
        <>
          <FormField label="이메일 (선택)" type="email" autoComplete="off" error={errors.email?.message} {...register("email")} />
          {genres.length > 0 && (
            <fieldset className="flex flex-col gap-1">
              <legend className="text-sm font-medium">선호 장르</legend>
              <div className="flex flex-wrap gap-x-4">
                {genres.map((genre) => (
                  <label key={genre} className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" value={genre} className="size-5" {...register("favorite_genres")} />
                    {genre}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="flex flex-col gap-1">
            <label htmlFor="customer-memo" className="text-sm font-medium">메모</label>
            <textarea id="customer-memo" rows={3} maxLength={1000} className={textareaClass} {...register("memo")} />
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-5" {...register("marketing_opt_in")} />
            마케팅 연락에 동의
          </label>
        </>
      )}
      {duplicate && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          <span>이미 등록된 손님이에요: {duplicate.name}</span>
          {onDuplicate && (
            <Button type="button" variant="outline" className="min-h-11 text-foreground" onClick={() => onDuplicate(duplicate)}>
              {duplicate.name} 고객 선택
            </Button>
          )}
        </div>
      )}
      <Button type="submit" className="min-h-11" disabled={pending}>저장</Button>
    </form>
  );
}

/** C-01 [+ 고객 등록] */
export function NewCustomerButton({ slug, genres }: { slug: string; genres: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" className="min-h-11" onClick={() => setOpen(true)}>+ 고객 등록</Button>
      {open && (
        <Modal title="고객 등록" onClose={() => setOpen(false)}>
          <CustomerForm slug={slug} genres={genres} onSaved={() => setOpen(false)} />
        </Modal>
      )}
    </>
  );
}
