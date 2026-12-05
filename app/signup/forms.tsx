"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { textLinkClass } from "@/components/auth-card";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { useActionForm } from "@/components/use-action-form";
import { accountSchema, defaultPrefix, storeInfoSchema, TRIAL_DAYS, type AccountValues, type StoreInfoValues } from "@/lib/auth/signup";
import { checkSlug, createAccount, createMyStore, type SignupResult, type SlugCheck } from "./actions";

const TermsLinks = () => (
  <p className="flex gap-3 text-sm">
    <Link href="/terms" target="_blank" className={textLinkClass}>이용약관</Link>
    <Link href="/privacy" target="_blank" className={textLinkClass}>개인정보 처리 위탁</Link>
  </p>
);

export function AccountForm() {
  const { register, handleSubmit, formState: { errors } } = useForm<AccountValues>({
    resolver: zodResolver(accountSchema),
    defaultValues: { agree: false },
  });
  const { result, pending, run } = useActionForm();
  const exists = (result as SignupResult).exists;
  if (result.message) return <p role="status" className="text-sm break-keep">{result.message}</p>;
  return (
    <form method="post" noValidate className="flex flex-col gap-3" onSubmit={handleSubmit((v) => run(() => createAccount(v)))}>
      <FormField label="이름" autoComplete="name" error={errors.name?.message} {...register("name")} />
      <FormField label="이메일" type="email" autoComplete="username" error={errors.email?.message} {...register("email")} />
      <FormField label="비밀번호" type="password" autoComplete="new-password" error={errors.password?.message} {...register("password")} />
      <FormField label="비밀번호 확인" type="password" autoComplete="new-password" error={errors.passwordConfirm?.message} {...register("passwordConfirm")} />
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" className="size-5" {...register("agree")} />
        이용약관과 개인정보 처리 위탁에 동의합니다
      </label>
      {errors.agree && <p role="alert" className="text-sm text-destructive">{errors.agree.message}</p>}
      <TermsLinks />
      <FormMessage error={result.error} />
      {exists && <Link href="/login" className={textLinkClass}>로그인</Link>}
      <Button type="submit" className="min-h-11" disabled={pending}>인증 메일 받기</Button>
    </form>
  );
}

const SLUG_MESSAGES = { TAKEN: "이미 사용 중", RESERVED: "이미 사용 중 (예약된 주소)", INVALID: "영문 소문자·숫자·하이픈 3~30자" };

export function StoreForm({ today }: { today: string }) {
  const { register, handleSubmit, setValue, watch, getValues, formState: { errors, dirtyFields } } = useForm<StoreInfoValues>({
    resolver: zodResolver(storeInfoSchema),
    defaultValues: { name: "", slug: "", prefix: "OB" },
  });
  const [step, setStep] = useState<2 | 3>(2);
  const [check, setCheck] = useState<{ slug: string; result: SlugCheck }>();
  const { result, pending, run } = useActionForm();
  const slug = watch("slug");
  const prefix = watch("prefix");

  // 입력을 잠깐 멈추면 중복·예약어를 확인한다
  useEffect(() => {
    if (!slug) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const next = await checkSlug(slug);
      if (!stale && next) setCheck({ slug, result: next });
    }, 400);
    return () => { stale = true; clearTimeout(timer); };
  }, [slug]);

  const status = check?.slug === slug ? check.result : undefined;
  const choose = (value: string) => {
    setValue("slug", value, { shouldDirty: true, shouldValidate: true });
    if (!dirtyFields.prefix) setValue("prefix", defaultPrefix(value));
  };

  if (step === 3) {
    const v = getValues();
    const rows = [["서점 이름", v.name], ["랜딩 주소", `/s/${v.slug}`], ["주문번호", `${v.prefix}-${today}-001`]];
    return (
      <div className="flex flex-col gap-3">
        <h2 className="font-semibold">3. 확인</h2>
        <dl className="flex flex-col gap-1 rounded-xl border p-3 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-wrap justify-between gap-x-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-all">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm break-keep">{TRIAL_DAYS}일 체험으로 시작합니다. [서점 만들기]를 누르면 이용약관과 개인정보 처리 위탁에 동의하는 것입니다.</p>
        <TermsLinks />
        <FormMessage error={result.error ?? Object.values(result.fieldErrors ?? {})[0]} />
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setStep(2)}>이전</Button>
          <Button type="button" className="min-h-11 flex-1" disabled={pending} onClick={() => run(() => createMyStore(getValues()))}>서점 만들기</Button>
        </div>
      </div>
    );
  }

  return (
    <form method="post" noValidate className="flex flex-col gap-3" onSubmit={handleSubmit(async (v) => {
      const next = await checkSlug(v.slug);
      if (next) setCheck({ slug: v.slug, result: next });
      if (next?.available) setStep(3);
    })}>
      <h2 className="font-semibold">2. 서점 정보</h2>
      <FormField label="서점 이름" autoComplete="organization" error={errors.name?.message} {...register("name")} />
      <FormField
        label="주소용 영문 이름"
        autoCapitalize="none"
        autoComplete="off"
        error={errors.slug?.message}
        {...register("slug", { onChange: (e) => { if (!dirtyFields.prefix) setValue("prefix", defaultPrefix(e.target.value)); } })}
      />
      {status && (
        <div role="status" aria-label="주소 확인" className="text-sm">
          {status.available ? <span className="text-green-700">사용 가능 ✓</span> : <span className="text-destructive">{SLUG_MESSAGES[status.reason ?? "TAKEN"]}</span>}
          {status.suggestions.length > 0 && (
            <span className="ml-2 inline-flex flex-wrap gap-2">
              {status.suggestions.map((s) => (
                <button key={s} type="button" className={textLinkClass} onClick={() => choose(s)}>{s}</button>
              ))}
            </span>
          )}
        </div>
      )}
      <FormField label="주문번호 접두어" autoCapitalize="characters" error={errors.prefix?.message} {...register("prefix")} />
      <p className="text-sm text-muted-foreground">미리보기: {prefix}-{today}-001</p>
      <Button type="submit" className="min-h-11">다음</Button>
    </form>
  );
}
