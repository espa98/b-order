"use client";

// E-02 직원: 초대·재발송·취소, 해제, 대표 양도 (F-STORE-03·05)
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { cancelInvitation, cancelTransfer, inviteMember, removeMember, requestTransfer, type AdminResult } from "@/app/actions/store-admin";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/form-field";
import { Field, linkClass, selectClass } from "@/components/inventory/ui";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { inviteSchema } from "@/lib/store/schemas";

/** inline: 실패를 토스트 대신 화면에 직접 보여 준다(휴대폰에서 토스트가 버튼을 가리지 않게) */
function useAdminAction({ inline = false } = {}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<AdminResult>();
  const run = (action: () => Promise<AdminResult>, onDone?: () => void) =>
    start(async () => {
      const next = await action();
      setResult(next);
      if (!next.ok) {
        if (!inline) toast("error", next.error);
        return;
      }
      toast("success", next.message);
      onDone?.();
    });
  return { pending, result, run };
}

/** 경고(다른 서점 소속, 메일 실패)와 한도 안내는 토스트가 사라져도 남긴다 */
function Notice({ result, slug }: { result?: AdminResult; slug: string }) {
  if (result?.ok && result.warning) return <p role="status" className="text-sm text-warn-foreground">{result.warning}</p>;
  if (result && !result.ok && result.limit) {
    return (
      <p className="text-sm text-destructive">
        {result.error} <Link href={`/s/${slug}/settings/billing`} className={linkClass}>요금제 보기</Link>
      </p>
    );
  }
  return null;
}

export function InviteForm({ slug }: { slug: string }) {
  const { register, handleSubmit, reset, formState: { errors } } = useForm<z.infer<typeof inviteSchema>>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "" },
  });
  const { pending, result, run } = useAdminAction();
  return (
    <form method="post" noValidate className="flex flex-col gap-2" onSubmit={handleSubmit((v) => run(() => inviteMember(slug, v), () => reset()))}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-56 flex-1">
          <FormField label="초대할 이메일" type="email" autoComplete="off" error={errors.email?.message} {...register("email")} />
        </div>
        <Button type="submit" className="min-h-11" disabled={pending}>+ 직원 초대</Button>
      </div>
      <Notice result={result} slug={slug} />
    </form>
  );
}

export function InvitationButtons({ slug, id, email }: { slug: string; id: string; email: string }) {
  const { pending, result, run } = useAdminAction();
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <Button variant="outline" className="min-h-11" disabled={pending} onClick={() => run(() => inviteMember(slug, { email }))}>재발송</Button>
        <ConfirmDialog
          trigger={<Button variant="outline" className="min-h-11" disabled={pending}>취소</Button>}
          title="초대를 취소할까요?"
          description={`${email}에게 보낸 초대 링크를 더 이상 쓸 수 없어요.`}
          confirmLabel="초대 취소"
          danger
          onConfirm={() => run(() => cancelInvitation(slug, id))}
        />
      </div>
      <Notice result={result} slug={slug} />
    </div>
  );
}

export function RemoveMemberButton({ slug, membershipId, name }: { slug: string; membershipId: string; name: string }) {
  const { pending, run } = useAdminAction();
  return (
    <ConfirmDialog
      trigger={<Button variant="outline" className="min-h-11" disabled={pending}>해제</Button>}
      title={`${name}님을 해제할까요?`}
      description="담당 주문은 대표에게 넘어갑니다."
      confirmLabel="해제"
      danger
      onConfirm={() => run(() => removeMember(slug, membershipId))}
    />
  );
}

export function TransferForm({ slug, staff }: { slug: string; staff: { userId: string; name: string }[] }) {
  const [to, setTo] = useState("");
  const [password, setPassword] = useState("");
  const { pending, result, run } = useAdminAction({ inline: true });
  return (
    <form
      method="post"
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => requestTransfer(slug, to, password), () => setPassword(""));
      }}
    >
      <Field label="받을 직원" htmlFor="transfer-to">
        <select id="transfer-to" value={to} onChange={(e) => setTo(e.target.value)} className={selectClass}>
          <option value="">직원 선택</option>
          {staff.map((s) => <option key={s.userId} value={s.userId}>{s.name}</option>)}
        </select>
      </Field>
      <FormField label="내 비밀번호" name="owner-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={result && !result.ok ? result.error : undefined} />
      <Button type="submit" className="min-h-11" disabled={pending || !to || !password}>양도 요청</Button>
    </form>
  );
}

export function CancelTransferButton({ slug, id }: { slug: string; id: string }) {
  const { pending, run } = useAdminAction();
  return (
    <Button variant="outline" className="min-h-11" disabled={pending} onClick={() => run(() => cancelTransfer(slug, id))}>
      요청 취소
    </Button>
  );
}
