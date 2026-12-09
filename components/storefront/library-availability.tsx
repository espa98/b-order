"use client";

import { useState, useTransition } from "react";
import { checkLibraryAvailability } from "@/app/actions/library";
import { Button } from "@/components/ui/button";

/** [대출 가능 확인]: 누를 때만 그 도서관 한 곳을 조회한다(목록을 열 때마다 여러 번 부르지 않게). */
export function LibraryAvailability({ slug, libCode, isbn13 }: { slug: string; libCode: string; isbn13: string }) {
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"ok" | "no" | "error">("ok");
  const [pending, start] = useTransition();

  function check() {
    start(async () => {
      const result = await checkLibraryAvailability(slug, libCode, isbn13);
      if (!result.ok) {
        setTone("error");
        return setMessage(result.error);
      }
      setTone(result.loanAvailable ? "ok" : "no");
      setMessage(!result.hasBook ? "지금은 소장하지 않아요" : result.loanAvailable ? "대출 가능해요" : "대출 중이에요");
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={check}>
        {pending ? "확인하는 중…" : "대출 가능 확인"}
      </Button>
      {message && (
        <span role="status" className={tone === "error" ? "text-sm text-destructive" : tone === "no" ? "text-sm text-warn-foreground" : "text-sm font-medium"}>
          {message}
        </span>
      )}
    </div>
  );
}
