import { Chip } from "@/components/chip";

export function BookCode({ code, variantLabel }: { code: string; variantLabel?: string | null }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className="font-mono text-sm">{code}</span>
      {variantLabel && <Chip className="border border-border">[{variantLabel}]</Chip>}
    </span>
  );
}
