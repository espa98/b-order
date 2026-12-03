/** 예스24·AI 실패: E-EXT 문구 + 대체 경로 버튼 (C-06) */
export function ExternalErrorBanner({ actions }: { actions?: React.ReactNode }) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-900">
      <p>도서 정보를 불러오지 못했어요. 매장에 등록된 도서로 검색하거나 직접 입력해 주세요.</p>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
