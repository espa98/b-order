"use client";

// 콘솔의 입력 폼. 검사는 서버 액션이 Zod로 한다.
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { createNotice, createPilotStore, deleteNotice, inviteOwner, recordRefund, runStoreAction, setBillingEnabled, savePlanLimits, saveSettings, type PlatformResult } from "@/app/actions/admin";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField, FormMessage } from "@/components/form-field";
import { Field, selectClass } from "@/components/inventory/ui";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { ERROR_VISIBLE_MS } from "@/lib/ui-timing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pilotStoreSchema, type PilotStoreValues, type StoreAction } from "@/lib/admin/schemas";

const areaClass = "min-h-24 w-full rounded-lg border border-input bg-card p-2 text-base focus-visible:border-ring focus-visible:outline-none";

/** 실패는 폼 아래에, 성공은 토스트로. 경고는 남겨 둔다. */
function usePlatformAction() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<PlatformResult>();
  const run = (action: () => Promise<PlatformResult>, onDone?: (result: Extract<PlatformResult, { ok: true }>) => void) =>
    start(async () => {
      const next = await action();
      setResult(next);
      if (!next.ok) return;
      toast("success", next.message);
      onDone?.(next);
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
  return { pending, run, feedback, reset: () => setResult(undefined) };
}

/** FormData의 값(모두 글자 입력) */
const values = (form: HTMLFormElement) => Object.fromEntries(new FormData(form)) as Record<string, string>;
const submit = (handler: (form: HTMLFormElement) => void) => (event: React.FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  handler(event.currentTarget);
};

export function PilotStoreForm() {
  const router = useRouter();
  const toast = useToast();
  const { register, handleSubmit, formState: { errors } } = useForm<PilotStoreValues>({
    resolver: zodResolver(pilotStoreSchema),
    defaultValues: { name: "", slug: "", prefix: "", email: "" },
  });
  const { pending, run, feedback } = usePlatformAction();
  const onSubmit = handleSubmit((v) => run(() => createPilotStore(v), (result) => {
    // 상세 화면으로 옮기면 이 폼의 경고가 사라진다
    if (result.warning) toast("error", result.warning);
    router.push(`/admin/stores/${result.storeId}`);
  }));
  return (
    <form method="post" noValidate className="flex max-w-md flex-col gap-3" onSubmit={onSubmit}>
      <FormField label="서점 이름" error={errors.name?.message} {...register("name")} />
      <FormField label="슬러그 (랜딩 주소 /s/…)" autoCapitalize="none" error={errors.slug?.message} {...register("slug")} />
      <FormField label="주문번호 접두어" autoCapitalize="characters" error={errors.prefix?.message} {...register("prefix")} />
      <FormField label="대표 이메일" type="email" autoComplete="off" error={errors.email?.message} {...register("email")} />
      <p className="text-sm text-muted-foreground">파일럿 요금제(프로 한도, 무료)로 만들고 대표 초대 메일을 보냅니다.</p>
      {feedback}
      <Button type="submit" className="min-h-11" disabled={pending}>서점 만들고 초대 보내기</Button>
    </form>
  );
}

export function OwnerInviteForm({ storeId, email }: { storeId: string; email?: string }) {
  const { pending, run, feedback } = usePlatformAction();
  return (
    <form method="post" noValidate className="flex flex-col gap-2" onSubmit={submit((f) => run(() => inviteOwner(storeId, values(f))))}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-52 flex-1">
          <FormField key={email} label="대표 이메일" name="email" type="email" autoComplete="off" defaultValue={email} />
        </div>
        <Button type="submit" className="min-h-11" disabled={pending}>{email ? "초대 재발송" : "대표 초대"}</Button>
      </div>
      {feedback}
    </form>
  );
}

const ACTIONS: Record<StoreAction, { label: string; description: string }> = {
  suspend: { label: "정지", description: "랜딩과 백오피스를 모두 쓸 수 없게 됩니다." },
  unsuspend: { label: "정지 해제", description: "정지 전 상태로 돌아갑니다." },
  billing: { label: "결제 연장", description: "유예·읽기 전용이면 유예를 다시 열고, 정상이면 결제 기간을 늘립니다." },
  trial: { label: "체험 연장", description: "남은 체험 종료일에 날짜를 더합니다." },
  plan: { label: "요금제 변경", description: "한도가 바로 바뀝니다. 파일럿으로 바꾸면 무료로 씁니다." },
  owner: { label: "대표 교체", description: "본인 확인 후에 진행해 주세요. 이전 대표는 직원이 됩니다." },
};

/** 조치 버튼 + 사유 모달 (F-ADM-02: 사유 필수) */
export function StoreActionButton({ storeId, kind, plans = [], staff = [] }: {
  storeId: string;
  kind: StoreAction;
  plans?: { id: string; name: string }[];
  staff?: { user_id: string; name: string; email: string }[];
}) {
  const [open, setOpen] = useState(false);
  const { pending, run, feedback, reset } = usePlatformAction();
  const { label, description } = ACTIONS[kind];
  const id = `action-${kind}`;
  return (
    <>
      <Button variant={kind === "suspend" ? "destructive" : "outline"} className="min-h-11" onClick={() => { reset(); setOpen(true); }}>{label}</Button>
      {open && (
        <Modal title={label} description={description} onClose={() => setOpen(false)}>
          <form method="post" noValidate className="flex flex-col gap-3" onSubmit={submit((f) => run(() => runStoreAction(storeId, { ...values(f), kind }), () => setOpen(false)))}>
            {(kind === "trial" || kind === "billing") && <FormField label="연장 일수 (1~90)" name="days" type="number" min={1} max={90} defaultValue={14} />}
            {kind === "plan" && (
              <Field label="새 요금제" htmlFor={`${id}-plan`}>
                <select id={`${id}-plan`} name="plan" className={selectClass} defaultValue="">
                  <option value="">요금제 선택</option>
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
            )}
            {kind === "owner" && (
              <Field label="새 대표 (이 서점의 직원)" htmlFor={`${id}-user`}>
                <select id={`${id}-user`} name="userId" className={selectClass} defaultValue="">
                  <option value="">직원 선택</option>
                  {staff.map((s) => <option key={s.user_id} value={s.user_id}>{s.name} ({s.email})</option>)}
                </select>
              </Field>
            )}
            <Field label="사유" htmlFor={`${id}-reason`}>
              <textarea id={`${id}-reason`} name="reason" maxLength={500} data-autofocus className={areaClass} />
            </Field>
            {feedback}
            <Button type="submit" className="min-h-11" disabled={pending}>{label} 실행</Button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function RefundButton({ invoiceId }: { invoiceId: string }) {
  const [open, setOpen] = useState(false);
  const { pending, run, feedback, reset } = usePlatformAction();
  return (
    <>
      <Button variant="outline" className="min-h-11" onClick={() => { reset(); setOpen(true); }}>환불 기록</Button>
      {open && (
        <Modal title="환불 기록" description="기록만 남겨요. 실제 환불은 결제사 화면에서 처리해 주세요." onClose={() => setOpen(false)}>
          <form method="post" noValidate className="flex flex-col gap-3" onSubmit={submit((f) => run(() => recordRefund(invoiceId, values(f)), () => setOpen(false)))}>
            <Field label="사유" htmlFor={`refund-${invoiceId}`}>
              <textarea id={`refund-${invoiceId}`} name="reason" maxLength={500} data-autofocus className={areaClass} />
            </Field>
            {feedback}
            <Button type="submit" className="min-h-11" disabled={pending}>기록</Button>
          </form>
        </Modal>
      )}
    </>
  );
}

/** 청구 시작 스위치: 켜면 체험이 끝난 서점부터 결제·유예·읽기 전용 흐름이 시작된다 */
export function BillingSwitch({ enabled }: { enabled: boolean }) {
  const { pending, run, feedback } = usePlatformAction();
  return (
    <div className="flex max-w-lg flex-col gap-2">
      <ConfirmDialog
        trigger={<Button variant={enabled ? "outline" : "default"} className="min-h-11 self-start" disabled={pending}>{enabled ? "청구 멈추기" : "청구 시작"}</Button>}
        title={enabled ? "청구를 멈출까요?" : "청구를 시작할까요?"}
        description={enabled ? "체험 종료·유예 종료에 따른 상태 전환이 멈춰요. 이미 읽기 전용인 서점은 그대로예요." : "체험이 끝난 서점부터 결제 수단 확인과 유예(14일)·읽기 전용 전환이 시작돼요."}
        confirmLabel={enabled ? "멈춤" : "시작"}
        danger={!enabled}
        onConfirm={() => run(() => setBillingEnabled(!enabled))}
      />
      {feedback}
    </div>
  );
}

export function NoticeForm() {
  const { pending, run, feedback } = usePlatformAction();
  return (
    <form method="post" noValidate className="flex max-w-lg flex-col gap-3" onSubmit={submit((f) => run(() => createNotice(values(f)), () => f.reset()))}>
      <FormField label="제목" name="title" maxLength={100} />
      <Field label="본문" htmlFor="notice-body"><textarea id="notice-body" name="body" maxLength={1000} className={areaClass} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="노출 시작 (비우면 지금)" name="startsAt" type="datetime-local" />
        <FormField label="노출 끝 (비우면 계속)" name="endsAt" type="datetime-local" />
      </div>
      {feedback}
      <Button type="submit" className="min-h-11" disabled={pending}>공지 등록</Button>
    </form>
  );
}

export function DeleteNoticeButton({ id, title }: { id: string; title: string }) {
  const { pending, run, feedback } = usePlatformAction();
  return (
    <>
      <ConfirmDialog
        trigger={<Button variant="outline" className="min-h-11" disabled={pending}>삭제</Button>}
        title="공지를 삭제할까요?"
        description={`"${title}" 배너가 모든 서점에서 사라집니다.`}
        confirmLabel="삭제"
        danger
        onConfirm={() => run(() => deleteNotice(id))}
      />
      {feedback}
    </>
  );
}

export function SettingsForm({ yes24DataToAi, reservedSlugs, defaultPlan, plans }: {
  yes24DataToAi: boolean;
  reservedSlugs: string;
  defaultPlan: string;
  plans: { id: string; name: string }[];
}) {
  const { pending, run, feedback } = usePlatformAction();
  const [form, setForm] = useState({ yes24DataToAi, reservedSlugs, defaultPlan });
  return (
    <form method="post" noValidate className="flex max-w-lg flex-col gap-3" onSubmit={submit(() => run(() => saveSettings(form)))}>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" role="switch" className="size-5" checked={form.yes24DataToAi} onChange={(e) => setForm({ ...form, yes24DataToAi: e.target.checked })} />
        예스24 응답을 AI에 전송
      </label>
      <Field label="예약 슬러그 (쉼표나 줄바꿈으로 구분)" htmlFor="reserved">
        <textarea id="reserved" className={areaClass} value={form.reservedSlugs} onChange={(e) => setForm({ ...form, reservedSlugs: e.target.value })} />
      </Field>
      <Field label="기본 요금제" htmlFor="default-plan">
        <select id="default-plan" className={selectClass} value={form.defaultPlan} onChange={(e) => setForm({ ...form, defaultPlan: e.target.value })}>
          {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      {feedback}
      <Button type="submit" className="min-h-11" disabled={pending}>설정 저장</Button>
    </form>
  );
}

export function PlanLimitForm({ plan }: {
  plan: { id: string; name: string; max_members: number; max_books: number | null; max_ai_per_month: number };
}) {
  const { pending, run, feedback } = usePlatformAction();
  const fields = [
    ["maxMembers", "계정 수", plan.max_members],
    ["maxBooks", "도서 수 (빈 칸 = 무제한)", plan.max_books ?? ""],
    ["maxAi", "월 AI", plan.max_ai_per_month],
  ] as const;
  return (
    <form
      method="post"
      noValidate
      aria-label={`${plan.name} 한도`}
      className="flex flex-col gap-2 card p-3"
      onSubmit={submit((f) => run(() => savePlanLimits({ ...values(f), plan: plan.id })))}
    >
      <h3 className="font-semibold">{plan.name}</h3>
      <div className="grid items-end gap-2 sm:grid-cols-4">
        {fields.map(([name, label, value]) => (
          <Field key={name} label={label} htmlFor={`${plan.id}-${name}`}>
            <Input key={value} id={`${plan.id}-${name}`} name={name} inputMode="numeric" defaultValue={value} />
          </Field>
        ))}
        <Button type="submit" variant="outline" className="min-h-11" disabled={pending}>저장</Button>
      </div>
      {feedback}
    </form>
  );
}
