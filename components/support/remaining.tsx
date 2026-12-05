"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatRemaining } from "@/lib/format";

/** 남은 시간 hh:mm. 시간이 다 되면 화면을 다시 읽어 접근을 닫는다. */
export function Remaining({ until }: { until: string }) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const over = new Date(until).getTime() <= now;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (over) router.refresh();
  }, [over, router]);
  // 서버와 브라우저의 시각 차이로 생기는 첫 렌더 불일치는 무시한다
  return <span suppressHydrationWarning>{formatRemaining(until, now)}</span>;
}
