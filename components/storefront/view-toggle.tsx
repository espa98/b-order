"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { VIEW_COOKIE, type View } from "./view-mode";

const OPTIONS: [View, string][] = [["list", "목록"], ["card", "카드"]];
const optionClass = (active: boolean) =>
  cn("inline-flex min-h-11 min-w-14 items-center justify-center px-3 text-sm", active && "bg-primary font-bold text-primary-foreground");

/** 선택은 쿠키에 남겨 다음에도 같은 보기로 연다. hrefs가 있으면 링크(서버 화면), onSelect가 있으면 버튼(AI 검색처럼 다시 불러오면 안 되는 화면). */
export function ViewToggle({ view, hrefs, onSelect }: { view: View; hrefs?: Record<View, string>; onSelect?: (view: View) => void }) {
  const remember = (next: View) => {
    document.cookie = `${VIEW_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <div role="group" aria-label="보기 방식" className="inline-flex overflow-hidden rounded-lg border">
      {OPTIONS.map(([value, label]) =>
        hrefs ? (
          <Link
            key={value}
            href={hrefs[value]}
            prefetch={false}
            scroll={false}
            aria-current={view === value ? "true" : undefined}
            onClick={() => remember(value)}
            className={optionClass(view === value)}
          >
            {label}
          </Link>
        ) : (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => { remember(value); onSelect?.(value); }}
            className={optionClass(view === value)}
          >
            {label}
          </button>
        ),
      )}
    </div>
  );
}
