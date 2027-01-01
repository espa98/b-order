import { Store } from "lucide-react";
import { cn } from "@/lib/utils";

/** 서점 이름 옆 표시: 설정한 로고, 없으면 서점 아이콘 */
export function StoreMark({ logoUrl, className }: { logoUrl: string | null; className: string }) {
  return logoUrl
    // eslint-disable-next-line @next/next/no-img-element -- 서점이 올린 외부 주소
    ? <img src={logoUrl} alt="" className={cn("shrink-0 rounded object-cover", className)} />
    : <Store aria-hidden className={cn("shrink-0", className)} />;
}
