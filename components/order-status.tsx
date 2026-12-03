import { Chip } from "@/components/chip";
import type { Database } from "@/lib/supabase/database.types";

type Status = Database["public"]["Enums"]["order_status"];

const statuses: Record<Status, { label: string; className: string }> = {
  received: { label: "접수", className: "bg-gray-100 text-gray-700" },
  confirmed: { label: "확인", className: "bg-blue-100 text-blue-800" },
  awaiting_stock: { label: "입고대기", className: "bg-orange-100 text-orange-800" },
  ready: { label: "수령가능", className: "bg-green-100 text-green-800" },
  completed: { label: "완료", className: "bg-gray-600 text-white" },
  canceled: { label: "취소", className: "bg-gray-50 text-gray-500" },
  returned: { label: "반품", className: "bg-purple-100 text-purple-800" },
};

export function OrderStatus({ status }: { status: Status }) {
  return <Chip className={statuses[status].className}>{statuses[status].label}</Chip>;
}
