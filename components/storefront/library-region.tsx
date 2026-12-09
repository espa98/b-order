"use client";

import { LOAN_REGIONS } from "@/lib/data4library/filters";

/** 소장 도서관 지역 선택. 값을 바꾸면 바로 적용한다(GET 폼 제출). keep은 주소에 남길 다른 값(검색어 등). */
export function LibraryRegionForm({ action, region, keep }: { action: string; region: string; keep: Record<string, string> }) {
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      {Object.entries(keep).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <label htmlFor="library-region" className="text-sm">지역</label>
      <select
        key={region}
        id="library-region"
        name="region"
        defaultValue={region}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="min-h-11 min-w-0 rounded-lg border bg-card px-2 text-base"
      >
        <option value="">지역 선택</option>
        {LOAN_REGIONS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
      <noscript><button type="submit" className="min-h-11 rounded-lg border px-4 text-sm">보기</button></noscript>
    </form>
  );
}
