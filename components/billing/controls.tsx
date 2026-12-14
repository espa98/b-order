"use client";

// E-04·E-05의 입력. 검사와 쓰기는 서버 액션과 DB 함수가 한다.
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { cancelSubscription, changePlan, payNow, registerMethod, resumeSubscription, saveBusinessInfo, type BillingResult } from "@/app/actions/billing";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField, FormMessage } from "@/components/form-field";
import { useToast } from "@/components/toast";
import { ERROR_VISIBLE_MS } from "@/lib/ui-timing";
import { Button } from "@/components/ui/button";
import { businessInfoSchema } from "@/lib/billing/business";

function useBillingAction() {
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<BillingResult>();
  const run = (action: () => Promise<BillingResult>) =>
    start(async () => {
      const next = await action();
      setResult(next);
      if (!next.ok) return;
      toast("success", next.message);
      router.refresh();
    });
  useEffect(() => {
    if (!result || result.ok) return;
    const id = setTimeout(() => setResult(undefined), ERROR_VISIBLE_MS);
    return () => clearTimeout(id);
  }, [result]);
  const feedback = result && (
    <>
      {!result.ok && <FormMessage error={result.error} />}
      {result.ok && result.warning && <p role="status" className="text-sm text-warn-foreground">{result.warning}</p>}
    </>
  );
  return { pending, run, feedback };
}

export function PlanButton({ slug, planId, planName, disabled }: { slug: string; planId: string; planName: string; disabled?: boolean }) {
  const { pending, run, feedback } = useBillingAction();
  return (
    <div className="flex flex-col gap-1">
      <ConfirmDialog
        trigger={<Button variant="outline" className="min-h-11" disabled={pending || disabled}>{planName}으로 변경</Button>}
        title={`${planName}으로 바꿀까요?`}
        description="바로 새 요금제의 한도가 적용되고, 다음 결제부터 새 가격으로 청구돼요."
        confirmLabel="변경"
        onConfirm={() => run(() => changePlan(slug, planId))}
      />
      {feedback}
    </div>
  );
}

/** provider: 'mock'이면 개발용 테스트 카드 버튼, 아니면 결제사 화면으로 가는 버튼이 들어갈 자리 */
export function PaymentMethodButtons({ slug, provider, owes, businessReady }: { slug: string; provider: string | null; owes: boolean; businessReady: boolean }) {
  const { pending, run, feedback } = useBillingAction();
  if (!provider) return <p className="text-sm text-muted-foreground">결제 연동을 준비하고 있어요. 준비되면 여기서 결제 수단을 등록할 수 있어요.</p>;
  const token = () => Math.random().toString(36).slice(2, 12).replace(/[^a-z0-9]/g, "x") || "x";
  return (
    <div className="flex flex-col gap-2">
      {provider === "mock" ? (
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-11" disabled={pending || !businessReady} onClick={() => run(() => registerMethod(slug, `ok-${token()}`))}>테스트 카드 등록(결제 성공)</Button>
          <Button variant="outline" className="min-h-11" disabled={pending || !businessReady} onClick={() => run(() => registerMethod(slug, `fail-${token()}`))}>테스트 카드 등록(결제 실패)</Button>
        </div>
      ) : (
        <Button className="min-h-11 self-start" disabled>결제 수단 등록</Button>
      )}
      {owes && <Button variant="outline" className="min-h-11 self-start" disabled={pending} onClick={() => run(() => payNow(slug))}>지금 다시 결제</Button>}
      {feedback}
    </div>
  );
}

/** E-01 사업자 정보(Q-05, 발주서에도 인쇄). saved가 있으면 저장된 값으로 채운다. */
export function BusinessInfoForm({ slug, saved }: { slug: string; saved: { businessNo: string; businessName: string; representativeName: string } | null }) {
  const { pending, run, feedback } = useBillingAction();
  const [form, setForm] = useState({ businessNo: saved?.businessNo ?? "", businessName: saved?.businessName ?? "", representativeName: saved?.representativeName ?? "" });
  const [errors, setErrors] = useState<Partial<Record<keyof typeof form, string>>>({});
  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = businessInfoSchema.safeParse(form);
    // 틀린 칸 바로 아래에 알린다
    setErrors(parsed.success ? {} : Object.fromEntries(parsed.error.issues.map((i) => [i.path[0], i.message])));
    if (parsed.success) run(() => saveBusinessInfo(slug, form));
  }
  return (
    <form method="post" noValidate className="flex max-w-md flex-col gap-3" onSubmit={submit}>
      <FormField label="사업자등록번호" name="business-no" error={errors.businessNo} inputMode="numeric" autoComplete="off" placeholder="123-45-67891" value={form.businessNo} onChange={(e) => setForm({ ...form, businessNo: e.target.value })} />
      <FormField label="상호" name="business-name" error={errors.businessName} autoComplete="organization" maxLength={100} value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
      <FormField label="대표자 이름" name="representative-name" error={errors.representativeName} autoComplete="off" maxLength={50} value={form.representativeName} onChange={(e) => setForm({ ...form, representativeName: e.target.value })} />
      {feedback}
      <Button type="submit" className="min-h-11 self-start" disabled={pending}>{saved ? "사업자 정보 수정" : "사업자 정보 저장"}</Button>
    </form>
  );
}

export function CancelPanel({ slug, scheduled, endText }: { slug: string; scheduled: boolean; endText: string }) {
  const { pending, run, feedback } = useBillingAction();
  const [password, setPassword] = useState("");
  if (scheduled) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm">해지가 예약돼 있어요. {endText}</p>
        <Button variant="outline" className="min-h-11 self-start" disabled={pending} onClick={() => run(() => resumeSubscription(slug))}>해지 예약 취소</Button>
        {feedback}
      </div>
    );
  }
  return (
    <div className="flex max-w-sm flex-col gap-2">
      <FormField label="내 비밀번호" name="cancel-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <ConfirmDialog
        trigger={<Button className="min-h-11 self-start bg-destructive text-white hover:bg-destructive/90" disabled={pending || !password}>해지하기</Button>}
        title="정말 해지할까요?"
        description={`${endText} 그 뒤 90일 동안 보관하고 삭제해요. 먼저 전체 데이터를 내보내 두세요.`}
        confirmLabel="해지"
        danger
        onConfirm={() => run(async () => { const r = await cancelSubscription(slug, password); setPassword(""); return r; })}
      />
      {feedback}
    </div>
  );
}
