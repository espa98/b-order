"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useForm } from "react-hook-form";
import { updateBook } from "@/app/actions/stock";
import { FormField } from "@/components/form-field";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { bookEditSchema, type BookEditValues } from "@/lib/stock/schemas";
import { Field, selectClass } from "./ui";

export function BookEditForm({ slug, bookId, bookCode, suppliers, values }: {
  slug: string;
  bookId: string;
  bookCode: string;
  suppliers: { id: string; name: string }[];
  values: BookEditValues;
}) {
  const router = useRouter();
  const toast = useToast();
  const { register, handleSubmit, getValues, formState: { errors } } = useForm({
    resolver: zodResolver(bookEditSchema),
    defaultValues: values,
  });
  const [pending, start] = useTransition();
  const field = (name: keyof BookEditValues, label: string, props: React.ComponentProps<"input"> = {}) => (
    <FormField label={label} error={errors[name]?.message} {...props} {...register(name)} />
  );

  const submit = handleSubmit(() =>
    start(async () => {
      const result = await updateBook(slug, bookId, getValues());
      if (!result.ok) return toast("error", result.error);
      toast("success", "도서 정보를 저장했어요.");
      router.push(`/s/${slug}/books/${bookCode}`);
    }),
  );

  return (
    <form noValidate method="post" onSubmit={submit} className="flex w-full max-w-xl flex-col gap-3">
      {field("title", "제목")}
      {field("author", "저자")}
      {field("price", "판매가(원)", { inputMode: "numeric" })}
      {field("variant_label", "구분명")}
      {field("safety_stock", "안전 재고", { inputMode: "numeric" })}
      <Field label="기본 매입처" htmlFor="book-supplier">
        <select id="book-supplier" className={selectClass} {...register("default_supplier_id")}>
          <option value="">없음</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
      {field("tags", "태그 (쉼표로 구분)")}
      {field("memo", "내부 메모")}
      <p className="text-sm text-muted-foreground">수량은 입고와 재고 조정으로만 바뀌어요.</p>
      <Button type="submit" className="min-h-11" disabled={pending}>저장</Button>
    </form>
  );
}
