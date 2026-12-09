import { Chip } from "@/components/chip";
import type { Database } from "@/lib/supabase/database.types";

type Status = Database["public"]["Enums"]["order_status"];

const statuses: Record<Status, { label: string; className: string }> = {
  received: { label: "접수", className: "bg-secondary text-secondary-foreground ring-1 ring-border" },
  confirmed: { label: "확인", className: "bg-info text-info-foreground" },
  awaiting_stock: { label: "입고대기", className: "bg-warn text-warn-foreground" },
  ready: { label: "수령가능", className: "bg-ok text-ok-foreground" },
  completed: { label: "완료", className: "bg-primary text-primary-foreground" },
  canceled: { label: "취소", className: "bg-neutral text-neutral-foreground" },
  returned: { label: "반품", className: "bg-notice text-notice-foreground" },
};

export function OrderStatus({ status, label }: { status: Status; label?: string }) {
  return <Chip className={statuses[status].className}>{label ?? statuses[status].label}</Chip>;
}
