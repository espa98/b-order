// A-07 플랫폼 설정 (F-ADM-06)
import { BillingSwitch, PlanLimitForm, SettingsForm } from "@/components/admin/forms";
import { PageTitle } from "@/components/backoffice/pages";
import { requireAdmin } from "@/lib/admin/guard";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

export default async function AdminSettingsPage() {
  await requireAdmin();
  const supabase = await createClient();
  const [settings, plans] = await Promise.all([
    supabase.from("platform_settings").select("yes24_data_to_ai, reserved_slugs, default_plan_id, billing_enabled").single().then(unwrap),
    supabase.from("plans").select("id, name, max_members, max_books, max_ai_per_month, is_public").order("max_members").order("id").then(unwrap),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>플랫폼 설정</PageTitle>
      <SettingsForm
        yes24DataToAi={settings.yes24_data_to_ai}
        reservedSlugs={settings.reserved_slugs.join(", ")}
        defaultPlan={settings.default_plan_id}
        plans={plans.filter((p) => p.is_public)}
      />
      <section aria-labelledby="billing-start" className="flex max-w-3xl flex-col gap-2">
        <h2 id="billing-start" className="font-semibold">청구 시작: {settings.billing_enabled ? "켜짐" : "꺼짐"}</h2>
        <p className="text-sm text-muted-foreground">꺼져 있으면 체험이 끝나도 서점이 제한되지 않아요. 공개 요금제에 가격이 모두 있고 결제사 연동이 끝난 뒤에 켜세요.</p>
        <BillingSwitch enabled={settings.billing_enabled} />
      </section>
      <section aria-labelledby="plan-limits" className="flex max-w-3xl flex-col gap-2">
        <h2 id="plan-limits" className="font-semibold">요금제별 한도</h2>
        {plans.map((plan) => <PlanLimitForm key={plan.id} plan={plan} />)}
      </section>
    </div>
  );
}
