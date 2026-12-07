import { E_EXT } from "@/lib/messages";

/** 예스24·AI 실패: E-EXT 문구 + 대체 경로 버튼 (C-06) */
export function ExternalErrorBanner({ actions }: { actions?: React.ReactNode }) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-lg border border-warn-border bg-warn/50 p-3 text-sm text-warn-foreground">
      <p>{E_EXT}</p>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
