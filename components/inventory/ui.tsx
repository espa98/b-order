// 백오피스 도서·재고 화면에서 같이 쓰는 작은 조각 (서버·클라이언트 공용)
import { cn } from "@/lib/utils";

export const selectClass =
  "min-h-11 w-full min-w-0 rounded-lg border border-input bg-card px-2 text-base focus-visible:border-ring focus-visible:outline-none";
export const linkClass = "inline-flex min-h-11 items-center text-link underline";
export const chipLinkClass = (active: boolean) =>
  cn("inline-flex min-h-11 items-center rounded-full border px-4 text-sm whitespace-nowrap",
    active && "bg-primary text-primary-foreground");

export function Field({ label, htmlFor, children, className }: {
  label: string; htmlFor: string; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium">{label}</label>
      {children}
    </div>
  );
}

/** 좁은 화면에서는 표 안에서만 가로로 넘긴다 */
export function Table({ head, label, children }: { head: string[]; label: string; children: React.ReactNode }) {
  return (
    <div className="card w-full overflow-x-auto">
      <table aria-label={label} className="w-full text-sm whitespace-nowrap [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2">
        <thead className="bg-muted/60 text-left text-muted-foreground">
          <tr>{head.map((h) => <th key={h} scope="col" className="font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y">{children}</tbody>
      </table>
    </div>
  );
}

export const formatDay = (value: string) =>
  new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(value));

export const formatDateTime = (value: string) =>
  new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(value));

/** 서울 기준 오늘 yyyy-MM-dd */
export const seoulToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
