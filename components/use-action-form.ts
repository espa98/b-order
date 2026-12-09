"use client";

import { useEffect, useState, useTransition } from "react";
import type { FormResult } from "@/lib/auth/schemas";
import { ERROR_VISIBLE_MS } from "@/lib/ui-timing";

/** 서버 액션 호출 상태. 응답까지 pending이라 버튼을 비활성화한다 (C-04). */
export function useActionForm() {
  const [result, setResult] = useState<FormResult>({});
  const [pending, startTransition] = useTransition();
  // 오류는 일정 시간 뒤에 지운다 (안내 문구 message는 남긴다)
  useEffect(() => {
    if (!result.error && !result.fieldErrors) return;
    const id = setTimeout(() => setResult((r) => ({ ...r, error: undefined, fieldErrors: undefined })), ERROR_VISIBLE_MS);
    return () => clearTimeout(id);
  }, [result]);
  function run(action: () => Promise<FormResult | void>, onDone?: (result: FormResult) => void) {
    startTransition(async () => {
      const next = (await action()) ?? {}; // redirect하면 값이 없다
      setResult(next);
      onDone?.(next);
    });
  }
  return { result, pending, run };
}
