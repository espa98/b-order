import { PageTitle } from "@/components/backoffice/pages";
import { LogoutButton } from "@/components/logout-button";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";
import { PasswordForm, ProfileForm } from "./forms";

export default async function AccountPage({ params }: { params: Promise<{ slug: string }> }) {
  const { role } = await requireStoreContext((await params).slug);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile, error } = await supabase
    .from("profiles").select("display_name, phone, email").eq("id", user!.id).single();
  if (error) throw new Error(`내 정보 조회 실패: ${error.message}`);

  return (
    <div className="flex max-w-sm flex-col gap-6">
      <PageTitle>내 계정</PageTitle>
      <p className="text-sm text-muted-foreground">{String(profile.email)}</p>
      <ProfileForm name={profile.display_name} phone={profile.phone ?? ""} />
      <PasswordForm />
      {role === "owner" && <p className="text-sm">양도 전에는 서점을 떠날 수 없어요.</p>}
      <LogoutButton />
    </div>
  );
}
