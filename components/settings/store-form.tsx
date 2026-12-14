"use client";

// E-01 매장 정보 (F-STORE-02)
import { zodResolver } from "@hookform/resolvers/zod";
import { useRef, useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { saveLogo, saveStoreSettings, type AdminResult } from "@/app/actions/store-admin";
import { businessNoField } from "@/components/business-no-field";
import { FormField } from "@/components/form-field";
import { textareaClass } from "@/components/orders/customer-form";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pickupMessage } from "@/lib/orders/message";
import { LOGO_MAX_BYTES, LOGO_TYPES } from "@/lib/store/logo";
import { storeSettingsSchema, type StoreSettingsValues } from "@/lib/store/schemas";

const PLACEHOLDERS = ["고객명", "도서명", "권수", "금액", "서점명", "영업시간", "보관마감일"];

function useSubmit() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = (action: () => Promise<AdminResult>, onDone?: () => void) =>
    start(async () => {
      const result = await action();
      if (!result.ok) return toast("error", result.error);
      toast("success", result.message);
      onDone?.();
    });
  return { pending, run };
}

export function StoreForm({ slug, values, today, disabled }: {
  slug: string; values: StoreSettingsValues; today: string; disabled: boolean;
}) {
  const { register, handleSubmit, setValue, getValues, control, formState: { errors } } = useForm<StoreSettingsValues>({
    resolver: zodResolver(storeSettingsSchema),
    defaultValues: values,
  });
  const { pending, run } = useSubmit();
  const [name, hours, prefix, holdDays, template] = useWatch({ control, name: ["name", "businessHours", "orderPrefix", "holdDays", "template"] });
  // 서점 이름이 비어 있거나 상호와 같으면, 상호를 고칠 때 함께 바꾼다
  const lastBusinessName = useRef(values.businessName);
  const businessNameField = register("businessName", {
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const current = getValues("name");
      if (!disabled && (current === "" || current === lastBusinessName.current)) setValue("name", e.target.value.slice(0, 50));
      lastBusinessName.current = e.target.value;
    },
  });
  const templateField = register("template");
  const [textarea, setTextarea] = useState<HTMLTextAreaElement | null>(null);

  const insert = (key: string) => {
    const current = getValues("template");
    const start = textarea?.selectionStart ?? current.length;
    const end = textarea?.selectionEnd ?? current.length;
    const token = `{${key}}`;
    setValue("template", current.slice(0, start) + token + current.slice(end), { shouldDirty: true, shouldValidate: true });
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const preview = pickupMessage(template, {
    customerName: "홍길동",
    titles: ["오후의 서점"],
    quantity: 2,
    amount: 27000,
    storeName: name,
    businessHours: hours,
    readyAt: `${today}T12:00:00+09:00`,
    holdDays: Number(holdDays) || 0,
  });

  return (
    <form method="post" noValidate className="flex flex-col gap-3" onSubmit={handleSubmit((v) => run(() => saveStoreSettings(slug, v)))}>
      <p className="text-sm text-muted-foreground">
        사업자번호·상호·대표자명은 발주서 인쇄와 유료 전환에 써요. 비워 둘 수 있고, 넣을 때는 세 가지를 모두 넣어 주세요.
      </p>
      <FormField label="사업자번호" inputMode="numeric" autoComplete="off" placeholder="123-45-67891" error={errors.businessNo?.message} {...businessNoField(register("businessNo"))} />
      <FormField label="상호" autoComplete="organization" error={errors.businessName?.message} {...businessNameField} />
      <FormField label="서점 이름 (비우면 상호와 같게)" disabled={disabled} error={errors.name?.message} {...register("name")} />
      <FormField label="대표자명" autoComplete="off" error={errors.representativeName?.message} {...register("representativeName")} />
      <FormField label="주소" disabled={disabled} error={errors.address?.message} {...register("address")} />
      <FormField label="업태" placeholder="예: 소매업" error={errors.businessType?.message} {...register("businessType")} />
      <FormField label="종목" placeholder="예: 서적" error={errors.businessItem?.message} {...register("businessItem")} />
      <FormField label="연락처" type="tel" disabled={disabled} error={errors.phone?.message} {...register("phone")} />
      <FormField label="팩스" type="tel" disabled={disabled} error={errors.fax?.message} {...register("fax")} />
      <FormField label="영업시간" disabled={disabled} error={errors.businessHours?.message} {...register("businessHours")} />
      <FormField label="주문번호 접두어" autoCapitalize="characters" maxLength={4} disabled={disabled} error={errors.orderPrefix?.message} {...register("orderPrefix")} />
      <p className="text-sm text-muted-foreground">
        미리보기 {prefix}-{today.slice(2).replaceAll("-", "")}-001 · 바꾼 뒤에 만드는 주문번호와 도서 코드부터 적용돼요.
      </p>
      <FormField label="보관 일수 (1~60)" type="number" inputMode="numeric" min={1} max={60} disabled={disabled} error={errors.holdDays?.message} {...register("holdDays")} />

      <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="store-template" className="text-sm font-medium">수령 안내 템플릿</label>
          <div role="group" aria-label="치환자 넣기" className="flex flex-wrap gap-2">
            {PLACEHOLDERS.map((key) => (
              <Button key={key} type="button" variant="outline" className="min-h-11" onClick={() => insert(key)}>{`{${key}}`}</Button>
            ))}
          </div>
          <textarea
            id="store-template"
            rows={4}
            className={textareaClass}
            aria-invalid={!!errors.template}
            {...templateField}
            ref={(el) => {
              templateField.ref(el);
              setTextarea(el);
            }}
          />
          {errors.template && <p role="alert" className="text-sm text-destructive">{errors.template.message}</p>}
          <figure className="rounded-lg bg-muted p-3 text-sm">
            <figcaption className="text-xs text-muted-foreground">미리보기 (예시 주문)</figcaption>
            <p aria-label="안내 문구 미리보기" className="whitespace-pre-wrap break-words">{preview}</p>
          </figure>
        </div>

        <FormField label="선호 장르 (쉼표로 구분)" error={errors.genres?.message} {...register("genres")} />
      </fieldset>
      <Button type="submit" className="min-h-11" disabled={pending}>저장</Button>
    </form>
  );
}

export function LogoForm({ slug, logoUrl, disabled }: { slug: string; logoUrl: string | null; disabled: boolean }) {
  const { pending, run } = useSubmit();
  const toast = useToast();

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        const file = data.get("logo");
        // 큰 파일은 서버에 보내기 전에 막는다
        if (!(file instanceof File) || !LOGO_TYPES[file.type] || file.size > LOGO_MAX_BYTES) {
          return toast("error", "2MB 이하의 PNG·JPG·WEBP·GIF 이미지를 골라 주세요.");
        }
        run(() => saveLogo(slug, data), () => form.reset());
      }}
    >
      <label htmlFor="store-logo" className="text-sm font-medium">로고 (2MB 이하)</label>
      {logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- Storage 공개 주소
        <img src={logoUrl} alt="현재 로고" className="size-24 rounded-lg border object-contain" />
      )}
      <fieldset disabled={disabled || pending} className="flex min-w-0 flex-wrap gap-2">
        <Input id="store-logo" name="logo" type="file" accept={Object.keys(LOGO_TYPES).join(",")} className="min-h-11 flex-1" />
        <Button type="submit" variant="outline" className="min-h-11">올리기</Button>
        {logoUrl && (
          <Button type="button" variant="outline" className="min-h-11" onClick={() => run(() => saveLogo(slug, new FormData()))}>
            삭제
          </Button>
        )}
      </fieldset>
    </form>
  );
}
