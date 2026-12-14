/** 메뉴를 누르면 서버가 화면을 그리는 동안 바로 보여 주는 자리 표시 */
export function PageLoading() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">화면을 불러오는 중</span>
      <div aria-hidden className="flex animate-pulse flex-col gap-3">
        <div className="h-8 w-40 rounded-lg bg-muted" />
        <div className="h-11 w-full rounded-lg bg-muted" />
        <div className="h-48 w-full rounded-lg bg-muted" />
      </div>
    </div>
  );
}
