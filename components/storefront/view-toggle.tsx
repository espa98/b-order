"use client";

import { LayoutGrid, List } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { VIEW_COOKIE, type View } from "./view-mode";

const OPTIONS: [View, string, typeof List][] = [["list", "목록 보기", List], ["card", "카드 보기", LayoutGrid]];
const optionClass = (active: boolean) =>
  cn("inline-flex min-h-11 min-w-11 items-center justify-center px-3", active && "bg-primary text-primary-foreground");

/** 선택은 쿠키에 남겨 다음에도 같은 보기로 연다. hrefs가 있으면 링크(서버 화면), onSelect가 있으면 버튼(AI 검색처럼 다시 불러오면 안 되는 화면). */
export function ViewToggle({ view, hrefs, onSelect }: { view: View; hrefs?: Record<View, string>; onSelect?: (view: View) => void }) {
  const remember = (next: View) => {
    document.cookie = `${VIEW_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <div role="group" aria-label="보기 방식" className="inline-flex overflow-hidden rounded-lg border">
      {OPTIONS.map(([value, label, Icon]) =>
        hrefs ? (
          <Link
            key={value}
            href={hrefs[value]}
            prefetch={false}
            scroll={false}
            aria-current={view === value ? "true" : undefined}
            onClick={() => remember(value)}
            aria-label={label}
            title={label}
            className={optionClass(view === value)}
          >
            <Icon aria-hidden className="size-5" />
          </Link>
        ) : (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => { remember(value); onSelect?.(value); }}
            aria-label={label}
            title={label}
            className={optionClass(view === value)}
          >
            <Icon aria-hidden className="size-5" />
          </button>
        ),
      )}
    </div>
  );
}
