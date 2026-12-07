/** 이유 + 다음 행동 버튼 */
export function EmptyState({ message, action }: { message: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border bg-card border-dashed p-8 text-center">
      <p className="text-muted-foreground">{message}</p>
      {action}
    </div>
  );
}
