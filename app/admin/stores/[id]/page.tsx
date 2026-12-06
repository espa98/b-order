// A-02 서점 상세 (F-ADM-02). 서점 데이터는 집계 숫자만 보여 준다(고객·주문 열람은 지원 접근, 11단계).
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AUDIT_COLUMNS, PlatformAuditTable } from "@/components/admin/audit-table";
import { OwnerInviteForm, StoreActionButton } from "@/components/admin/forms";
import { PageTitle } from "@/components/backoffice/pages";
import { Remaining } from "@/components/support/remaining";
import { formatDay, linkClass } from "@/components/inventory/ui";
import { requireAdmin } from "@/lib/admin/guard";
import { STORE_STATUS_LABELS } from "@/lib/admin/labels";
import { formatBusinessNo } from "@/lib/billing/business";
import { unwrap, unwrapOptional } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

type Person = { user_id: string; name: string; email: string };
type Detail = {
  store: {
    id: string; name: string; slug: string; status: keyof typeof STORE_STATUS_LABELS; plan_id: string;
    trial_ends_at: string | null; created_at: string; order_prefix: string; address: string | null; phone: string | null;
    suspended_reason: string | null; support_access_until: string | null;
  };
  owner: Person | null;
  staff: Person[];
  owner_invitation: { email: string; expires_at: string; expired: boolean } | null;
  usage: {
    month_orders: number; books: number; max_books: number | null; members: number; max_members: number;
    yes24: number; ai_public: number; ai_member: number; max_ai: number;
  } | null;
  subscription: { status: string; current_period_end: string | null } | null;
};

const n = (value: number) => value.toLocaleString("ko-KR");

export default async function AdminStorePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_store_detail", { p_store: id });
  if (error) throw new Error(`서점 조회 실패: ${error.message}`);
  if (!data) notFound();
  const { store, owner, staff, owner_invitation: invitation, usage, subscription } = data as unknown as Detail;
  const [plans, logs, business] = await Promise.all([
    supabase.from("plans").select("id, name").order("id").then(unwrap),
    supabase.from("audit_logs").select(AUDIT_COLUMNS).eq("store_id", id).eq("actor_is_admin", true)
      .order("id", { ascending: false }).limit(50).then(unwrap),
    supabase.from("store_business_info").select("business_no, business_name, representative_name, updated_at")
      .eq("store_id", id).maybeSingle().then(unwrapOptional),
  ]);
  const planName = plans.find((p) => p.id === store.plan_id)?.name ?? store.plan_id;
  const supportUntil = store.support_access_until;
  const supportOpen = !!supportUntil && new Date(supportUntil) > new Date();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/admin/stores" className={`${linkClass} text-sm`}>서점 목록</Link>
        <PageTitle>{store.name}</PageTitle>
      </div>

      {store.status !== "closed" && (
        <div role="group" aria-label="조치" className="flex flex-wrap gap-2">
          {store.status === "suspended"
            ? <StoreActionButton storeId={id} kind="unsuspend" />
            : <StoreActionButton storeId={id} kind="suspend" />}
          {store.status === "trial" && <StoreActionButton storeId={id} kind="trial" />}
          <StoreActionButton storeId={id} kind="plan" plans={plans.filter((p) => p.id !== store.plan_id)} />
          {staff.length > 0 && <StoreActionButton storeId={id} kind="owner" staff={staff} />}
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="기본 정보">
          <Info label="랜딩"><Link href={`/s/${store.slug}`} className={linkClass}>/s/{store.slug}</Link></Info>
          <Info label="상태">{STORE_STATUS_LABELS[store.status]}</Info>
          {store.suspended_reason && <Info label="정지 사유">{store.suspended_reason}</Info>}
          <Info label="가입일">{formatDay(store.created_at)}</Info>
          <Info label="주문번호 접두어">{store.order_prefix}</Info>
          <Info label="주소">{store.address ?? "-"}</Info>
          <Info label="연락처">{store.phone ?? "-"}</Info>
        </Card>

        <Card title="대표">
          {owner ? (
            <>
              <Info label="이름">{owner.name}</Info>
              <Info label="이메일">{owner.email}</Info>
            </>
          ) : (
            <>
              <p className="text-sm">
                {invitation
                  ? `초대 ${invitation.expired ? "만료" : "대기"} · ${invitation.email} · ${formatDay(invitation.expires_at)}까지`
                  : "대표가 없어요. 초대를 보내 주세요."}
              </p>
              {["trial", "active", "past_due"].includes(store.status) && <OwnerInviteForm storeId={id} email={invitation?.email} />}
            </>
          )}
        </Card>

        <Card title="이번 달 사용량">
          {usage && (
            <>
              <Info label="주문">{n(usage.month_orders)}건</Info>
              <Info label="등록 도서">{n(usage.books)} / {usage.max_books === null ? "무제한" : n(usage.max_books)}</Info>
              <Info label="계정">{n(usage.members)} / {n(usage.max_members)}</Info>
              <Info label="AI (방문자 / 멤버)">{n(usage.ai_public)} / {n(usage.ai_member)} (한도 {n(usage.max_ai)})</Info>
              <Info label="예스24 호출">{n(usage.yes24)}</Info>
            </>
          )}
        </Card>

        <Card title="사업자 정보">
          {business ? (
            <>
              <Info label="상호">{business.business_name}</Info>
              <Info label="사업자등록번호">{formatBusinessNo(business.business_no)}</Info>
              <Info label="대표자">{business.representative_name}</Info>
              <Info label="저장일">{formatDay(business.updated_at)}</Info>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">아직 입력하지 않았어요. 유료 전환(결제 수단 등록) 전에 필요해요.</p>
          )}
        </Card>

        <Card title="구독·지원 접근">
          <Info label="요금제">{planName}</Info>
          {store.trial_ends_at && <Info label="체험 종료">{formatDay(store.trial_ends_at)}</Info>}
          <Info label="구독">
            {subscription
              ? `${subscription.status}${subscription.current_period_end ? ` · ${formatDay(subscription.current_period_end)}까지` : ""}`
              : "청구 정보 없음"}
          </Info>
          <Info label="지원 접근">
            {supportOpen ? <>지원 접근 허용됨 · 남은 <Remaining until={supportUntil} /></> : "허용 안 함"}
          </Info>
          {supportOpen && <Link href={`/admin/support/${id}`} prefetch={false} className={linkClass}>열람</Link>}
        </Card>
      </div>

      <section aria-labelledby="store-audit" className="flex flex-col gap-2">
        <h2 id="store-audit" className="font-semibold">이 서점의 플랫폼 감사 기록</h2>
        {logs.length === 0 ? <p className="text-sm text-muted-foreground">아직 기록이 없어요</p> : <PlatformAuditTable logs={logs} />}
      </section>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-2 rounded-xl border p-3">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <p className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}
