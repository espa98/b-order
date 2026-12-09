"use client";

import { LOAN_AGES, LOAN_REGIONS, type LoanFilter } from "@/lib/data4library/filters";

const selectClass = "min-h-11 min-w-0 rounded-lg border bg-card px-2 text-base";

/** 도서관 인기대출 조건. 값을 바꾸면 바로 적용한다(GET 폼 제출). */
export function LoanFilterForm({ action, filter }: { action: string; filter: LoanFilter }) {
  const submit = (event: React.ChangeEvent<HTMLSelectElement>) => event.currentTarget.form?.requestSubmit();
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="tab" value="library" />
      <label htmlFor="loan-region" className="text-sm">지역</label>
      <select key={`r${filter.region}`} id="loan-region" name="region" defaultValue={filter.region} onChange={submit} className={selectClass}>
        <option value="">전국</option>
        {LOAN_REGIONS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
      <label htmlFor="loan-age" className="text-sm">연령</label>
      <select key={`a${filter.age}`} id="loan-age" name="age" defaultValue={filter.age} onChange={submit} className={selectClass}>
        <option value="">전체</option>
        {LOAN_AGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
      </select>
      <noscript><button type="submit" className="min-h-11 rounded-lg border px-4 text-sm">적용</button></noscript>
    </form>
  );
}
