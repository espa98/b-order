"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** 허용 없음·만료. 레이아웃의 띠도 없어지게 한 번 다시 읽는다. */
export function SupportDenied() {
  const router = useRouter();
  useEffect(() => { router.refresh(); }, [router]);
  return (
    <div className="flex flex-col items-start gap-2">
      <p role="alert">대표의 허용이 필요해요</p>
      <Link href="/admin/stores" className="inline-flex min-h-11 items-center underline">서점 목록</Link>
    </div>
  );
}
