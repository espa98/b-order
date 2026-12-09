"use client";

import { SEARCH_SORTS, type SearchSort } from "@/lib/yes24/types";

/** 640px 미만 정렬 콤보박스: 값을 바꾸면 바로 적용한다 (GET 폼 제출). */
export function SortSelect({ action, q, storeOnly, sort }: { action: string; q: string; storeOnly: boolean; sort: SearchSort }) {
  return (
    <form action={action} className="flex items-center">
      <input type="hidden" name="q" value={q} />
      {storeOnly && <input type="hidden" name="store" value="1" />}
      <label htmlFor="search-sort" className="sr-only">정렬</label>
      <select
        key={sort}
        id="search-sort"
        name="sort"
        defaultValue={sort}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="min-h-11 min-w-0 rounded-lg border bg-card px-2 text-base"
      >
        {SEARCH_SORTS.map((s) => (
          <option key={s.value} value={s.value}>{s.label}</option>
        ))}
      </select>
    </form>
  );
}
