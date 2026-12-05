import "server-only";
import Link from "next/link";
import { nearLimits } from "@/lib/billing/limits";
import { storeUsage } from "@/lib/billing/usage";

/** 한도 80% 안내 (F-PLAN-01). 대표에게만 그린다. */
export async function UsageBanner({ storeId, slug }: { storeId: string; slug: string }) {
  // 안내를 못 만들어도 백오피스는 그대로 쓴다
  const near = await storeUsage(storeId).then((u) => nearLimits(u.usage)).catch((error) => {
    console.error("사용량 안내 실패", error);
    return [];
  });
  if (!near.length) return null;
  return (
    <p role="status" aria-label="한도 안내" className="flex flex-wrap items-center gap-x-2 bg-orange-100 px-4 py-1 text-sm text-orange-900">
      <span>{near.map((x) => `${x.label} 한도의 80%를 넘었어요 (${x.used.toLocaleString("ko-KR")}/${x.max.toLocaleString("ko-KR")})`).join(" · ")}</span>
      <Link href={`/s/${slug}/settings/billing`} className="inline-flex min-h-11 items-center underline">요금제 보기</Link>
    </p>
  );
}
