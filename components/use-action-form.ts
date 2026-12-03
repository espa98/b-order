"use client";

import { useState, useTransition } from "react";
import type { FormResult } from "@/lib/auth/schemas";

/** 서버 액션 호출 상태. 응답까지 pending이라 버튼을 비활성화한다 (C-04). */
export function useActionForm() {
  const [result, setResult] = useState<FormResult>({});
  const [pending, startTransition] = useTransition();
  function run(action: () => Promise<FormResult | void>, onDone?: (result: FormResult) => void) {
    startTransition(async () => {
      const next = (await action()) ?? {}; // redirect하면 값이 없다
      setResult(next);
      onDone?.(next);
    });
  }
  return { result, pending, run };
}
