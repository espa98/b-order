"use client";

import { ScanButton } from "./scan-button";

/** 검색 폼(GET)에 ISBN을 넣고 제출한다: 스캐너의 "13자리 + Enter"와 같다 */
export function SearchScanButton({ inputId }: { inputId: string }) {
  return (
    <ScanButton
      onIsbn={(isbn) => {
        const input = document.getElementById(inputId) as HTMLInputElement | null;
        if (!input?.form) return;
        input.value = isbn;
        input.form.requestSubmit();
      }}
    />
  );
}
