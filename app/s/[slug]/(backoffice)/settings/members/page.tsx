// E-02 직원 (대표)
import { PageTitle } from "@/components/backoffice/pages";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { formatDateTime, formatDay, Table } from "@/components/inventory/ui";
import { CancelTransferButton, InvitationButtons, InviteForm, RemoveMemberButton, TransferForm } from "@/components/settings/members";
import { E_PERM } from "@/lib/errors";
import { unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";

export default async function MembersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { store, role, writable } = await requireStoreContext((await params).slug);
  if (role !== "owner") return <p role="alert">{E_PERM}</p>;
  const supabase = await createClient();
  const [memberRows, invitations, storeRow, transfers] = await Promise.all([
    supabase.from("memberships")
      .select("id, user_id, role, created_at, profiles!memberships_user_id_fkey(display_name, email)")
      .eq("store_id", store.id).eq("status", "active").order("created_at").then(unwrap),
    supabase.from("invitations").select("id, email, expires_at")
      .eq("store_id", store.id).is("accepted_at", null).is("canceled_at", null).order("created_at").then(unwrap),
    supabase.from("stores").select("plans(max_members)").eq("id", store.id).single().then(unwrap),
    supabase.from("ownership_transfers").select("id, to_user_id, status, expires_at")
      .eq("store_id", store.id).order("created_at", { ascending: false }).limit(1).then(unwrap),
  ]);

  const members = memberRows
    .map((m) => ({
      id: m.id, userId: m.user_id, role: m.role, joinedAt: m.created_at,
      name: m.profiles?.display_name ?? "-", email: String(m.profiles?.email ?? "-"),
    }))
    .sort((a, b) => Number(b.role === "owner") - Number(a.role === "owner"));
  const now = new Date();
  const expired = (at: string) => new Date(at) <= now;
  const used = members.length + invitations.filter((i) => !expired(i.expires_at)).length;
  const max = storeRow.plans?.max_members ?? 0;
  const staff = members.filter((m) => m.role === "staff");

  const transfer = transfers[0];
  const transferName = transfer && (members.find((m) => m.userId === transfer.to_user_id)?.name ?? "직원");
  const pending = transfer?.status === "pending" && !expired(transfer.expires_at);
  const lapsed = transfer && !pending && (transfer.status === "pending" || transfer.status === "expired");

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTitle>직원</PageTitle>
        <p className="text-sm">계정 수 <strong>{used}</strong> / {max} <span className="text-muted-foreground">(대기 중 초대 포함)</span></p>
      </div>

      <Table label="멤버" head={["이름", "이메일", "역할", "가입일", ""]}>
        {members.map((m) => (
          <tr key={m.id}>
            <td>{m.name}</td>
            <td>{m.email}</td>
            <td>{m.role === "owner" ? "대표" : "직원"}</td>
            <td>{formatDay(m.joinedAt)}</td>
            <td className="text-right">
              {m.role === "staff" && writable && <RemoveMemberButton slug={store.slug} membershipId={m.id} name={m.name} />}
            </td>
          </tr>
        ))}
      </Table>

      <section aria-labelledby="invite-title" className="flex flex-col gap-3">
        <h2 id="invite-title" className="font-semibold">대기 중 초대</h2>
        {writable && <InviteForm slug={store.slug} />}
        {invitations.length === 0 ? (
          <EmptyState message="대기 중인 초대가 없어요" />
        ) : (
          <ul aria-label="대기 중 초대 목록" className="divide-y rounded-lg border bg-card">
            {invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span className="min-w-0 break-all">
                  {String(i.email)}
                  <span className="ml-2 text-muted-foreground">만료 {formatDateTime(i.expires_at)}</span>
                  {expired(i.expires_at) && <Chip className="ml-2 border">만료됨</Chip>}
                </span>
                {writable && <InvitationButtons slug={store.slug} id={i.id} email={String(i.email)} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="transfer-title" className="flex max-w-sm flex-col gap-3">
        <h2 id="transfer-title" className="font-semibold">대표 양도</h2>
        <p className="text-sm text-muted-foreground">직원이 7일 안에 수락하면 그 직원이 대표가 되고, 나는 직원이 돼요.</p>
        {pending ? (
          <>
            <p className="text-sm">{transferName}님에게 요청을 보냈어요. 만료 {formatDateTime(transfer.expires_at)}</p>
            {writable && <CancelTransferButton slug={store.slug} id={transfer.id} />}
          </>
        ) : (
          <>
            {lapsed && <p className="text-sm">{transferName}님에게 보낸 지난 요청은 만료됨</p>}
            {transfer?.status === "declined" && <p className="text-sm">{transferName}님이 지난 요청을 거절했어요.</p>}
            {staff.length === 0 ? (
              <p className="text-sm">넘겨받을 직원이 없어요. 먼저 직원을 초대해 주세요.</p>
            ) : (
              writable && <TransferForm slug={store.slug} staff={staff.map((s) => ({ userId: s.userId, name: `${s.name} (${s.email})` }))} />
            )}
          </>
        )}
      </section>
    </div>
  );
}
