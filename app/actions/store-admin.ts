"use server";

// 서점 설정·직원·대표 양도 서버 액션. 쓰기는 DB 함수만 부른다(규칙 2). 권한 검사는 함수가 한다.
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { errorMessage, E_SAVE } from "@/lib/errors";
import { sendMail } from "@/lib/mail";
import { requireStoreContext } from "@/lib/store/context";
import { LOGO_BUCKET, LOGO_MAX_BYTES, LOGO_TYPES } from "@/lib/store/logo";
import { hasBusinessInfo, inviteSchema, splitGenres, storeSettingsSchema } from "@/lib/store/schemas";
import { createClient } from "@/lib/supabase/server";

export type AdminResult = { ok: true; message: string; warning?: string } | { ok: false; error: string; limit?: boolean };

const fail = (error: string) => ({ ok: false as const, error });
const done = (message: string, warning?: string) => {
  revalidatePath("/s/[slug]", "layout");
  return { ok: true as const, message, warning };
};
const uuid = z.uuid();
const E_PASSWORD = "비밀번호가 올바르지 않아요.";

export async function saveStoreSettings(slug: string, values: unknown): Promise<AdminResult> {
  const { store, writable } = await requireStoreContext(slug);
  const parsed = storeSettingsSchema.safeParse(values);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_store_profile", {
    p_store: store.id,
    // 읽기 전용 서점은 사업자 정보만 저장한다(결제를 다시 하려면 필요하다)
    p_patch: writable ? {
      name: v.name, address: v.address, phone: v.phone, fax: v.fax, business_hours: v.businessHours, order_prefix: v.orderPrefix,
      pickup_hold_days: Number(v.holdDays), pickup_message_template: v.template, genres: splitGenres(v.genres),
    } : undefined,
    p_business: hasBusinessInfo(v) ? {
      business_no: v.businessNo, business_name: v.businessName, representative_name: v.representativeName,
      business_type: v.businessType, business_item: v.businessItem,
    } : undefined,
  });
  if (error) return fail(errorMessage(error));
  return done("매장 정보를 저장했어요.");
}

/** form에 logo 파일이 있으면 올리고, 없으면 지운다. */
export async function saveLogo(slug: string, form: FormData): Promise<AdminResult> {
  const { store, role } = await requireStoreContext(slug);
  if (role !== "owner") return fail(errorMessage({ message: "OWNER_ONLY" }));
  const file = form.get("logo");
  const supabase = await createClient();
  const storage = supabase.storage.from(LOGO_BUCKET);

  let path: string | null = null;
  if (file instanceof File) {
    const ext = LOGO_TYPES[file.type];
    if (!ext || file.size === 0 || file.size > LOGO_MAX_BYTES) return fail("2MB 이하의 PNG·JPG·WEBP·GIF 이미지를 골라 주세요.");
    path = `${store.id}/${randomUUID()}.${ext}`;
    const { error } = await storage.upload(path, file, { contentType: file.type });
    if (error) return fail(E_SAVE);
  }

  const { data: before } = await supabase.from("stores").select("logo_url").eq("id", store.id).single();
  const { error } = await supabase.rpc("update_store_settings", { p_store: store.id, p_patch: { logo_url: path } });
  if (error) {
    if (path) await storage.remove([path]);
    return fail(errorMessage(error));
  }
  // 이전 파일 삭제가 실패해도 설정은 이미 바뀌었다
  if (before?.logo_url) await storage.remove([before.logo_url]);
  return done(path ? "로고를 저장했어요." : "로고를 삭제했어요.");
}

export async function inviteMember(slug: string, values: unknown): Promise<AdminResult> {
  const { store, userName } = await requireStoreContext(slug);
  const parsed = inviteSchema.safeParse(values);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("invite_member", { p_store: store.id, p_email: parsed.data.email });
  if (error) return { ...fail(errorMessage(error)), limit: error.message === "MEMBER_LIMIT" };

  // 토큰은 메일에만 넣고 화면으로 돌려보내지 않는다
  const invite = data as { email: string; token: string; store_name: string; other_store: boolean };
  const origin = (await headers()).get("origin");
  const sent = !!origin && (await sendMail(
    invite.email,
    `[B-ORDER] ${invite.store_name} 직원 초대`,
    `${userName}님이 ${invite.store_name}의 직원으로 초대했어요.\n\n아래 링크에서 수락해 주세요. (7일 동안 유효)\n${origin}/invite/${invite.token}\n`,
  ));
  const warnings = [
    invite.other_store && "이미 다른 서점 소속인 계정이에요. 그 서점에서 해제되기 전에는 수락할 수 없어요.",
    !sent && "초대는 만들었지만 메일을 보내지 못했어요. 잠시 후 [재발송]을 눌러 주세요.",
  ].filter(Boolean).join(" ");
  return done(sent ? "초대 메일을 보냈어요." : "초대를 만들었어요.", warnings || undefined);
}

export async function cancelInvitation(slug: string, id: string): Promise<AdminResult> {
  await requireStoreContext(slug);
  if (!uuid.safeParse(id).success) return fail(errorMessage({ message: "INVALID_INPUT" }));
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_invitation", { p_invitation: id });
  if (error) return fail(errorMessage(error));
  return done("초대를 취소했어요.");
}

export async function removeMember(slug: string, membershipId: string): Promise<AdminResult> {
  await requireStoreContext(slug);
  if (!uuid.safeParse(membershipId).success) return fail(errorMessage({ message: "INVALID_INPUT" }));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("remove_member", { p_membership: membershipId });
  if (error) return fail(errorMessage(error));
  const moved = (data as { orders_moved: number }).orders_moved;
  return done(moved > 0 ? `해제했어요. 담당 주문 ${moved}건을 대표에게 넘겼어요.` : "해제했어요.");
}

/** 비밀번호 재입력 확인 (F-STORE-05) */
async function passwordMatches(supabase: Awaited<ReturnType<typeof createClient>>, password: string) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email || !password) return false;
  return !(await supabase.auth.signInWithPassword({ email: user.email, password })).error;
}

export async function requestTransfer(slug: string, toUserId: string, password: string): Promise<AdminResult> {
  const { store } = await requireStoreContext(slug);
  if (!uuid.safeParse(toUserId).success) return fail(errorMessage({ message: "NOT_STAFF" }));
  const supabase = await createClient();
  if (!(await passwordMatches(supabase, String(password)))) return fail(E_PASSWORD);
  const { error } = await supabase.rpc("request_ownership_transfer", { p_store: store.id, p_to_user: toUserId });
  if (error) return fail(errorMessage(error));
  return done("요청을 보냈어요.");
}

export async function cancelTransfer(slug: string, id: string): Promise<AdminResult> {
  await requireStoreContext(slug);
  if (!uuid.safeParse(id).success) return fail(errorMessage({ message: "INVALID_INPUT" }));
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_ownership_transfer", { p_transfer: id });
  if (error) return fail(errorMessage(error));
  return done("양도 요청을 취소했어요.");
}

/** 수락은 비밀번호가 필요하고, 거절은 필요 없다. 결과 메일(UF-15)은 실패해도 처리에는 영향이 없다. */
export async function respondTransfer(slug: string, id: string, accept: boolean, password = ""): Promise<AdminResult> {
  const { store } = await requireStoreContext(slug);
  if (!uuid.safeParse(id).success) return fail(errorMessage({ message: "INVALID_INPUT" }));
  const supabase = await createClient();
  if (accept && !(await passwordMatches(supabase, String(password)))) return fail(E_PASSWORD);

  const { data: transfer } = await supabase.from("ownership_transfers").select("from_user_id, to_user_id").eq("id", id).maybeSingle();
  const { error } = await supabase.rpc("respond_ownership_transfer", { p_transfer: id, p_accept: accept === true });
  if (error) return fail(errorMessage(error));

  if (transfer) {
    const ids = accept ? [transfer.from_user_id, transfer.to_user_id] : [transfer.from_user_id];
    const { data: people } = await supabase.from("profiles").select("email").in("id", ids);
    const text = accept
      ? `${store.name}의 대표 권한이 넘어갔어요. 로그인해 바뀐 메뉴를 확인해 주세요.`
      : `${store.name}의 대표 양도 요청을 직원이 거절했어요. 대표는 바뀌지 않았어요.`;
    await Promise.all((people ?? []).map((p) =>
      sendMail(String(p.email), `[B-ORDER] 대표 양도 ${accept ? "완료" : "거절"}`, text)));
  }
  return done(accept ? "이제 대표예요." : "양도 요청을 거절했어요.");
}

/** E-06 지원 접근: 켜면 72시간 (F-STORE-06) */
export async function setSupportAccess(slug: string, on: boolean): Promise<AdminResult> {
  const { store } = await requireStoreContext(slug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_support_access", { p_store: store.id, p_on: on === true });
  if (error) return fail(errorMessage(error));
  return done(on ? "72시간 동안 허용했어요." : "지원 접근을 껐어요.");
}
