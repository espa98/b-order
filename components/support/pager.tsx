import Link from "next/link";
import { linkClass } from "@/components/inventory/ui";
import { PAGE_SIZE } from "@/lib/admin/support";

export function Pager({ base, page, count }: { base: string; page: number; count: number | null }) {
  const last = Math.max(Math.ceil((count ?? 0) / PAGE_SIZE), 1);
  if (last === 1) return null;
  const href = (p: number) => `${base}${base.includes("?") ? "&" : "?"}page=${p}`;
  return (
    <nav aria-label="페이지" className="flex items-center justify-center gap-4">
      {page > 1 && <Link href={href(page - 1)} prefetch={false} className={linkClass}>이전</Link>}
      <span className="text-sm">{page} / {last}</span>
      {page < last && <Link href={href(page + 1)} prefetch={false} className={linkClass}>다음</Link>}
    </nav>
  );
}
