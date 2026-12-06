// E-05 내보내기·해지 (대표, F-PLAN-05)
import { CancelPanel } from "@/components/billing/controls";
import { PageTitle } from "@/components/backoffice/pages";
import { formatDay, linkClass } from "@/components/inventory/ui";
import { E_PERM } from "@/lib/errors";
import { requireStoreContext } from "@/lib/store/context";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";

export default async function ExportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { store, role } = await requireStoreContext((await params).slug);
  if (role !== "owner") return <p role="alert">{E_PERM}</p>;
  const supabase = await createClient();
  const sub = await supabase.from("subscriptions").select("canceled_at, current_period_end").eq("store_id", store.id).maybeSingle().then(unwrap);
  const end = sub?.current_period_end && new Date(sub.current_period_end) > new Date() ? formatDay(sub.current_period_end) : null;
  const endText = end ? `${end}까지 그대로 쓸 수 있어요.` : "해지하면 바로 닫혀요.";

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <PageTitle>내보내기·해지</PageTitle>
      <section aria-label="전체 데이터 내보내기" className="flex flex-col gap-2 rounded-xl border p-3">
        <h2 className="font-semibold">전체 데이터 내보내기</h2>
        <p className="text-sm text-muted-foreground">도서·주문(품목 포함)·고객·판매·입고·매입처 반품을 CSV로 묶은 ZIP 파일이에요. 엑셀에서 바로 열 수 있어요.</p>
        <a href={`/s/${store.slug}/settings/export/download`} className={`${linkClass} inline-flex min-h-11 items-center self-start font-semibold`}>ZIP 파일 내려받기</a>
        <p className="text-xs text-muted-foreground">고객 연락처가 들어 있으니 안전한 곳에 보관해 주세요. 내려받은 기록은 남아요.</p>
      </section>
      <section aria-label="해지" className="flex flex-col gap-2 rounded-xl border p-3">
        <h2 className="font-semibold">해지</h2>
        <ul className="list-disc pl-5 text-sm text-muted-foreground">
          <li>해지하면 현재 결제 기간이 끝날 때까지 쓸 수 있어요. {endText}</li>
          <li>그 뒤에는 서점 화면을 열 수 없고, 데이터는 90일 동안 보관한 뒤 삭제해요. 보관 중에도 대표가 데이터를 내려받을 수 있어요.</li>
          <li>삭제하면 되돌릴 수 없어요. 청구 기록은 남아요.</li>
        </ul>
        <CancelPanel slug={store.slug} scheduled={!!sub?.canceled_at} endText={endText} />
      </section>
    </div>
  );
}
