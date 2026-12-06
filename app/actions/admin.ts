"use server";

// 슈퍼유저 콘솔 서버 액션. 쓰기는 DB 함수만 부르고, 슈퍼유저 검사는 함수가 한다.
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { noticeSchema, ownerEmailSchema, pilotStoreSchema, planLimitSchema, settingsSchema, storeActionSchema } from "@/lib/admin/schemas";
import { errorMessage } from "@/lib/errors";
import { sendMail } from "@/lib/mail";
import { createClient } from "@/lib/supabase/server";

export type PlatformResult = { ok: true; message: string; warning?: string; storeId?: string } | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });
const invalid = (error: z.ZodError) => fail(error.issues[0].message);
const done = (message: string, extra: { warning?: string; storeId?: string } = {}) => {
  revalidatePath("/admin", "layout");
  return { ok: true as const, message, ...extra };
};
const uuid = z.uuid();
const badInput = () => fail(errorMessage({ message: "INVALID_INPUT" }));

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** 대표 초대를 만들고 메일을 보낸다. 토큰은 메일에만 넣고 화면으로 돌려보내지 않는다. */
async function sendOwnerInvite(supabase: Supabase, storeId: string, email: string) {
  const { data, error } = await supabase.rpc("admin_invite_owner", { p_store: storeId, p_email: email });
  if (error) return { error: errorMessage(error) };
  const invite = data as { email: string; token: string; store_name: string; other_store: boolean };
  const origin = (await headers()).get("origin");
  const sent = !!origin && (await sendMail(
    invite.email,
    `[B-ORDER] ${invite.store_name} 대표 초대`,
    `${invite.store_name}의 대표로 초대했어요.\n\n아래 링크에서 수락해 주세요. (7일 동안 유효)\n${origin}/invite/${invite.token}\n`,
  ));
  const warning = [
    invite.other_store && "이미 다른 서점 소속인 계정이라 수락할 수 없어요. 다른 이메일로 다시 보내 주세요.",
    !sent && "초대는 만들었지만 메일을 보내지 못했어요. 잠시 후 다시 보내 주세요.",
  ].filter(Boolean).join(" ");
  return { warning: warning || undefined };
}

export async function createPilotStore(values: unknown): Promise<PlatformResult> {
  const parsed = pilotStoreSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error);
  const { name, slug, prefix, email } = parsed.data;
  const supabase = await createClient();
  const { data: storeId, error } = await supabase.rpc("create_store", { p_name: name, p_slug: slug, p_prefix: prefix });
  if (error) return fail(errorMessage(error));
  // 서점은 이미 만들어졌다. 초대에 실패하면 상세 화면에서 다시 보낸다.
  const invite = await sendOwnerInvite(supabase, storeId, email);
  return done("파일럿 서점을 만들었어요.", {
    storeId,
    warning: invite.error ? `대표 초대를 만들지 못했어요. ${invite.error}` : invite.warning,
  });
}

export async function inviteOwner(storeId: string, values: unknown): Promise<PlatformResult> {
  const parsed = ownerEmailSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error);
  if (!uuid.safeParse(storeId).success) return badInput();
  const invite = await sendOwnerInvite(await createClient(), storeId, parsed.data.email);
  if (invite.error) return fail(invite.error);
  return done("대표 초대를 보냈어요.", { warning: invite.warning });
}

export async function runStoreAction(storeId: string, values: unknown): Promise<PlatformResult> {
  const parsed = storeActionSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error);
  if (!uuid.safeParse(storeId).success) return badInput();
  const action = parsed.data;
  const base = { p_store: storeId, p_reason: action.reason };
  const supabase = await createClient();
  const [call, message] = (() => {
    switch (action.kind) {
      case "suspend": return [supabase.rpc("admin_suspend_store", base), "서점을 정지했어요."] as const;
      case "unsuspend": return [supabase.rpc("admin_unsuspend_store", base), "정지를 해제했어요."] as const;
      case "trial": return [supabase.rpc("admin_extend_trial", { ...base, p_days: action.days }), "체험을 연장했어요."] as const;
      case "billing": return [supabase.rpc("admin_extend_billing", { ...base, p_days: action.days }), "결제를 연장했어요."] as const;
      case "plan": return [supabase.rpc("admin_change_plan", { ...base, p_plan: action.plan }), "요금제를 바꿨어요."] as const;
      case "owner": return [supabase.rpc("admin_replace_owner", { ...base, p_new_owner: action.userId }), "대표를 바꿨어요."] as const;
    }
  })();
  const { error } = await call;
  if (error) return fail(errorMessage(error));
  return done(message);
}

export async function recordRefund(invoiceId: string, values: unknown): Promise<PlatformResult> {
  const parsed = z.object({ reason: z.string().trim().min(1, "사유를 입력해 주세요.").max(500, "사유는 500자까지예요.") }).safeParse(values);
  if (!parsed.success) return invalid(parsed.error);
  if (!uuid.safeParse(invoiceId).success) return badInput();
  const { error } = await (await createClient()).rpc("admin_record_refund", { p_invoice: invoiceId, p_reason: parsed.data.reason });
  return error ? fail(errorMessage(error)) : done("환불을 기록했어요. 실제 환불은 결제사 화면에서 처리해 주세요.");
}

export async function setBillingEnabled(enabled: boolean): Promise<PlatformResult> {
  const { error } = await (await createClient()).rpc("admin_set_billing_enabled", { p_enabled: !!enabled });
  return error ? fail(errorMessage(error)) : done(enabled ? "청구를 시작했어요." : "청구를 멈췄어요.");
}

export async function createNotice(values: unknown): Promise<PlatformResult> {
  const parsed = noticeSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_create_notice", {
    p_title: v.title,
    p_body: v.body,
    p_starts: v.startsAt ?? new Date().toISOString(),
    // 생성 타입은 null을 허용하지 않지만 함수에서 null은 "끝 없음"
    p_ends: v.endsAt ?? (null as unknown as string),
  });
  if (error) return fail(errorMessage(error));
  revalidatePath("/s/[slug]", "layout");
  return done("공지를 등록했어요.");
}

export async function deleteNotice(id: string): Promise<PlatformResult> {
  if (!uuid.safeParse(id).success) return badInput();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_notice", { p_notice: id });
  if (error) return fail(errorMessage(error));
  revalidatePath("/s/[slug]", "layout");
  return done("공지를 삭제했어요.");
}

export async function saveSettings(values: unknown): Promise<PlatformResult> {
  const parsed = settingsSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_update_settings", {
    p_yes24_data_to_ai: parsed.data.yes24DataToAi,
    p_reserved_slugs: parsed.data.reservedSlugs,
    p_default_plan: parsed.data.defaultPlan,
  });
  if (error) return fail(errorMessage(error));
  return done("설정을 저장했어요.");
}

export async function savePlanLimits(values: unknown): Promise<PlatformResult> {
  const parsed = planLimitSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_update_plan", {
    p_plan: v.plan,
    p_max_members: v.maxMembers,
    p_max_books: v.maxBooks as number, // null = 무제한
    p_max_ai: v.maxAi,
  });
  if (error) return fail(errorMessage(error));
  return done("한도를 저장했어요.");
}
