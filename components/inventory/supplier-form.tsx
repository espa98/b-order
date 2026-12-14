"use client";

// K-07 등록·수정 패널. K-05의 "+ 새 매입처"에서도 쓴다.
import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { saveSupplier } from "@/app/actions/stock";
import { businessNoField } from "@/components/business-no-field";
import { FormField } from "@/components/form-field";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { SUPPLIER_KINDS } from "@/lib/stock/messages";
import { supplierSchema, type SupplierValues } from "@/lib/stock/schemas";
import { Field, selectClass } from "./ui";

const EMPTY: SupplierValues = {
  name: "", kind: "", contact: "", phone: "", memo: "", fax: "", email: "", business_no: "", partner_code: "", address: "",
};

export type SavedSupplier = { id: string; name: string; contact: string; phone: string; fax: string };

export function SupplierButton({ slug, label, supplierId, values = EMPTY, onSaved }: {
  slug: string;
  label: string;
  supplierId?: string;
  values?: SupplierValues;
  onSaved?: (supplier: SavedSupplier) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" className="min-h-11 shrink-0" onClick={() => setOpen(true)}>{label}</Button>
      {open && (
        <Modal title={supplierId ? "매입처 수정" : "매입처 등록"} onClose={() => setOpen(false)}>
          <SupplierForm
            slug={slug}
            supplierId={supplierId}
            values={values}
            onSaved={(s) => { setOpen(false); onSaved?.(s); }}
          />
        </Modal>
      )}
    </>
  );
}

function SupplierForm({ slug, supplierId, values, onSaved }: {
  slug: string;
  supplierId?: string;
  values: SupplierValues;
  onSaved: (supplier: SavedSupplier) => void;
}) {
  const toast = useToast();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(supplierSchema), defaultValues: values });
  const [pending, start] = useTransition();
  const field = (name: keyof SupplierValues, label: string, props: React.ComponentProps<"input"> = {}) => (
    <FormField label={label} error={errors[name]?.message} {...props} {...register(name)} />
  );
  const submit = handleSubmit((parsed) =>
    start(async () => {
      const result = await saveSupplier(slug, parsed, supplierId);
      if (!result.ok) return toast("error", result.error);
      toast("success", "매입처를 저장했어요.");
      onSaved({ id: result.id, name: parsed.name, contact: parsed.contact, phone: parsed.phone, fax: parsed.fax });
    }),
  );

  return (
    // 입고 전표 폼 안의 모달에서 열려도 바깥 폼이 제출되지 않게 한다
    <form noValidate method="post" className="flex flex-col gap-3" onSubmit={(e) => { e.stopPropagation(); void submit(e); }}>
      {field("name", "이름")}
      <Field label="유형" htmlFor="supplier-kind">
        <select id="supplier-kind" className={selectClass} {...register("kind")}>
          <option value="">선택 안 함</option>
          {SUPPLIER_KINDS.map((k) => <option key={k}>{k}</option>)}
        </select>
      </Field>
      {field("contact", "담당자")}
      {field("phone", "연락처", { type: "tel" })}
      {field("fax", "팩스", { type: "tel" })}
      {field("email", "이메일", { type: "email" })}
      <FormField label="사업자등록번호" inputMode="numeric" placeholder="000-00-00000" error={errors.business_no?.message} {...businessNoField(register("business_no"))} />
      {field("partner_code", "거래처 코드")}
      {field("address", "주소")}
      {field("memo", "메모")}
      <Button type="submit" className="min-h-11" disabled={pending}>저장</Button>
    </form>
  );
}
