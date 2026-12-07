import { Chip } from "@/components/chip";
import { stockState } from "@/lib/format";

const tones = {
  ok: "bg-neutral text-neutral-foreground",
  low: "bg-warn text-warn-foreground",
  none: "bg-danger text-danger-foreground",
};

export function StockBadge({ onHand, available, safetyStock }: { onHand: number; available: number; safetyStock: number }) {
  const { tone, label } = stockState(onHand, available, safetyStock);
  return <Chip className={tones[tone]}>{label}</Chip>;
}
