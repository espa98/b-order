"use client";

import { useCallback, useRef } from "react";

/** C-04: 같은 내용을 다시 보내면 같은 키, 내용을 고치면 새 키 */
export function useIdemKey() {
  const last = useRef({ payload: "", key: "" });
  return useCallback((values: unknown) => {
    const payload = JSON.stringify(values);
    if (payload !== last.current.payload) last.current = { payload, key: crypto.randomUUID() };
    return last.current.key;
  }, []);
}
