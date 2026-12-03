import { Chip } from "@/components/chip";
import { stockState } from "@/lib/format";

const tones = {
  ok: "bg-gray-100 text-gray-700",
  low: "bg-orange-100 text-orange-800",
  none: "bg-red-100 text-red-800",
};

export function StockBadge({ onHand, available, safetyStock }: { onHand: number; available: number; safetyStock: number }) {
  const { tone, label } = stockState(onHand, available, safetyStock);
  return <Chip className={tones[tone]}>{label}</Chip>;
}
