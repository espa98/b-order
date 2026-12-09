// L-01 멤버 모드 "내 주문 현황" (F-LAND-07). 카드를 누르면 O-01이 같은 조건으로 열린다.
import Link from "next/link";
import { seoulToday } from "@/components/inventory/ui";
import { OrderStatus } from "@/components/order-status";
import { applyOrderFilter, type OrderFilter } from "@/lib/orders/list-filter";
import { currentUserId } from "@/lib/orders/queries";
import type { Storefront } from "@/lib/store/storefront";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

type Card = { label: string; status?: "received" | "awaiting_stock" | "ready"; filter: OrderFilter };

function cards(today: string): Card[] {
  return [
    { label: "접수", status: "received", filter: {} },
    { label: "입고확정", status: "awaiting_stock", filter: {} },
    { label: "수령가능", status: "ready", filter: {} },
    { label: "오늘 등록", filter: { from: today, to: today } },
    { label: "보관 초과", status: "ready", filter: { overdue: "1" } },
  ];
}

export async function OrderSummary({ member, base }: { member: NonNullable<Storefront["member"]>; base: string }) {
  const supabase = await createClient();
  const myId = await currentUserId();

  const count = async (card: Card, mine: boolean) => {
    // O-01과 같은 함수·같은 조건
    let request = supabase
      .rpc("search_orders", { p_store: member.store.id, p_query: "" }, { count: "exact", head: true })
      .select("id");
    request = applyOrderFilter(request, { ...card.filter, assignee: mine ? "mine" : "" }, myId);
    if (card.status) request = request.eq("status", card.status);
    const { count, error } = await request;
    if (error) throw new Error(`주문 현황 조회 실패: ${error.message}`);
    return count ?? 0;
  };
  const href = (card: Card, mine: boolean) =>
    `${base}/orders?${new URLSearchParams({
      ...(card.status ? { status: card.status } : {}),
      ...(card.filter as Record<string, string>),
      ...(mine ? { assignee: "mine" } : {}),
    })}`;

  const list = cards(seoulToday());
  const owner = member.role === "owner";
  const [mine, all] = await Promise.all([
    Promise.all(list.map((c) => count(c, true))),
    owner ? Promise.all(list.map((c) => count(c, false))) : Promise.resolve<number[]>([]),
  ]);

  return (
    <section aria-label="내 주문 현황" className="flex flex-col gap-2">
      <h2 className="text-lg font-bold">내 주문 현황</h2>
      {/* 휴대폰: 가로 스크롤 */}
      <ul className="flex gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-5">
        {list.map((card, i) => (
          <li key={card.label} className="min-w-28 shrink-0">
            <Link
              href={href(card, true)}
              prefetch={false}
              className={cn("flex min-h-16 flex-col gap-1 card p-3", card.filter.overdue && mine[i] > 0 && "border-danger-border")}
            >
              <span className="text-sm">
                {card.status && !card.filter.overdue ? <OrderStatus status={card.status} label={card.label} /> : card.label}
              </span>
              <strong className="text-2xl">{mine[i]}</strong>
            </Link>
          </li>
        ))}
      </ul>
      {owner && (
        <p aria-label="서점 전체 주문 현황" className="flex flex-wrap items-center gap-x-3 text-sm">
          <strong>서점 전체</strong>
          {list.map((card, i) => (
            <Link key={card.label} href={href(card, false)} prefetch={false} className="inline-flex min-h-11 items-center underline">
              {card.label} {all[i]}
            </Link>
          ))}
        </p>
      )}
    </section>
  );
}
