// E-01 매장 정보 (대표)
import { PageTitle } from "@/components/backoffice/pages";
import { BusinessInfoForm } from "@/components/billing/controls";
import { seoulToday } from "@/components/inventory/ui";
import { LogoForm, StoreForm } from "@/components/settings/store-form";
import { Input } from "@/components/ui/input";
import { formatBusinessNo } from "@/lib/billing/business";
import { E_PERM } from "@/lib/errors";
import { requireStoreContext } from "@/lib/store/context";
import { logoPublicUrl } from "@/lib/store/logo";
import { createClient } from "@/lib/supabase/server";

export default async function StoreSettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { store, role, writable } = await requireStoreContext((await params).slug);
  if (role !== "owner") return <p role="alert">{E_PERM}</p>;
  const supabase = await createClient();
  const { data, error } = await supabase.from("stores")
    .select("name, slug, address, phone, fax, business_hours, logo_url, order_prefix, pickup_hold_days, pickup_message_template, genres")
    .eq("id", store.id).single();
  if (error) throw new Error(`서점 조회 실패: ${error.message}`);
  const { data: business, error: businessError } = await supabase.from("store_business_info")
    .select("business_no, business_name, representative_name").eq("store_id", store.id).maybeSingle();
  if (businessError) throw new Error(`사업자 정보 조회 실패: ${businessError.message}`);

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <PageTitle>매장 정보</PageTitle>
      <div className="flex flex-col gap-1">
        <label htmlFor="store-slug" className="text-sm font-medium">주소(슬러그)</label>
        <Input id="store-slug" value={`/s/${String(data.slug)}`} readOnly className="bg-muted" />
        <p className="text-sm text-muted-foreground">바꾸려면 슈퍼유저에게 문의해 주세요.</p>
      </div>
      <LogoForm slug={store.slug} logoUrl={logoPublicUrl(data.logo_url)} disabled={!writable} />
      <StoreForm
        slug={store.slug}
        today={seoulToday()}
        disabled={!writable}
        values={{
          name: data.name,
          address: data.address ?? "",
          phone: data.phone ?? "",
          fax: data.fax ?? "",
          businessHours: data.business_hours ?? "",
          orderPrefix: data.order_prefix,
          holdDays: String(data.pickup_hold_days),
          template: data.pickup_message_template,
          genres: data.genres.join(", "),
        }}
      />
      {/* 읽기 전용이어도 저장할 수 있다: 결제를 다시 하려면 필요하다 */}
      <section aria-label="사업자 정보" className="flex flex-col gap-2 card p-3">
        <h2 className="font-semibold">사업자 정보</h2>
        <p className="text-sm text-muted-foreground">
          발주서에 상호와 사업자등록번호가 인쇄돼요. 유료로 전환할 때도 필요해요. 비워 둘 수 있고, 저장할 때는 세 칸을 모두 넣어 주세요.
        </p>
        <BusinessInfoForm
          key={business?.business_no ?? "empty"}
          slug={store.slug}
          saved={business ? { businessNo: formatBusinessNo(business.business_no), businessName: business.business_name, representativeName: business.representative_name } : null}
        />
      </section>
    </div>
  );
}
