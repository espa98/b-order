"use client";

// M-08 입고 후 예약 확인: 기다리는 주문(오래된 순, 기본 전체 체크) → 입고 안내 대상
import { useState, useTransition } from "react";
import { reserveWaitingOrders } from "@/app/actions/orders";
import type { ReceiveCandidate } from "@/app/actions/stock";
import { formatDateTime } from "@/components/inventory/ui";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import type { Watch } from "@/lib/orders/queries";
import { WatchList } from "./watches";

type Waiting = { orderId: string; orderNo: string; createdAt: string; customer: string; lines: string[] };

/** 후보는 (주문, 도서) 단위: 주문별로 묶는다. 서버가 오래된 순으로 준다. */
function group(candidates: ReceiveCandidate[]) {
  const orders = new Map<string, Waiting>();
  for (const c of candidates) {
    const order = orders.get(c.order_id) ??
      { orderId: c.order_id, orderNo: c.order_no, createdAt: c.created_at, customer: c.customer_name, lines: [] };
    order.lines.push(`${c.title} (${c.book_code}) ${c.needed}권`);
    orders.set(c.order_id, order);
  }
  return [...orders.values()];
}

export function AfterReceipt({ slug, storeName, candidates, watches, onClose }: {
  slug: string;
  storeName: string;
  candidates: ReceiveCandidate[];
  watches: Watch[];
  onClose: () => void;
}) {
  const toast = useToast();
  const orders = group(candidates);
  const [step, setStep] = useState<"orders" | "watches">(orders.length ? "orders" : "watches");
  const [checked, setChecked] = useState(() => new Set(orders.map((o) => o.orderId)));
  const [pending, start] = useTransition();
  const next = () => (step === "orders" && watches.length ? setStep("watches") : onClose());

  function reserve() {
    start(async () => {
      const result = await reserveWaitingOrders(slug, [...checked]);
      if (!result.ok) return toast("error", result.error);
      const done = result.results.filter((r) => r.ok);
      const failed = result.results.length - done.length;
      const reserved = done.reduce((sum, r) => sum + r.reserved, 0);
      const short = done.reduce((sum, r) => sum + r.shortage, 0);
      toast("success", short ? `${reserved}권 예약했어요. 아직 ${short}권이 부족해요.` : `${reserved}권 예약했어요.`);
      if (failed) toast("error", `${failed}건은 예약하지 못했어요. 주문 상태를 확인해 주세요.`);
      next();
    });
  }

  if (step === "watches") {
    return (
      <Modal title="입고 안내" description="연락한 손님은 '안내함'으로 표시해 주세요." onClose={onClose}>
        <WatchList slug={slug} storeName={storeName} watches={watches} />
        <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>닫기</Button>
      </Modal>
    );
  }

  return (
    <Modal title={`기다리는 주문 ${orders.length}건이 있어요`} description="예약할 주문을 골라 주세요. 오래된 순이에요." onClose={onClose}>
      <ul aria-label="기다리는 주문" className="flex flex-col gap-2">
        {orders.map((o) => (
          <li key={o.orderId}>
            <label className="flex min-h-11 items-start gap-3 rounded-lg border bg-card p-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-5 shrink-0"
                checked={checked.has(o.orderId)}
                onChange={() =>
                  setChecked((current) => {
                    const set = new Set(current);
                    if (!set.delete(o.orderId)) set.add(o.orderId);
                    return set;
                  })
                }
              />
              <span>
                <span className="font-mono">{o.orderNo}</span> {o.customer} · {formatDateTime(o.createdAt)}
                <span className="block text-muted-foreground">{o.lines.join(", ")}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={next}>나중에</Button>
        <Button type="button" className="min-h-11" disabled={pending || checked.size === 0} onClick={reserve}>예약하기</Button>
      </div>
    </Modal>
  );
}
