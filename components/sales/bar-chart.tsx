"use client";

// R-01 순매출 막대(일/월). 한 계열이라 범례 없이 제목이 이름이고, 같은 값은 아래 표에도 있다.
import { useState } from "react";
import { formatWon } from "@/lib/format";

export function BarChart({ label, points }: { label: string; points: { name: string; value: number }[] }) {
  const [active, setActive] = useState<number>();
  const max = Math.max(0, ...points.map((p) => p.value));
  const min = Math.min(0, ...points.map((p) => p.value));
  const span = max - min || 1;
  const zero = (max / span) * 100;
  const shown = active === undefined ? undefined : points[active];

  return (
    <figure className="flex flex-col gap-1 rounded-lg border bg-card p-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground" aria-live="polite">
          {shown ? `${shown.name} · ${formatWon(shown.value)}` : `최고 ${formatWon(max)}${min < 0 ? ` · 최저 ${formatWon(min)}` : ""}`}
        </span>
      </figcaption>
      <div className="w-full overflow-x-auto">
        <div className="relative flex h-40 min-w-full gap-[2px]" style={{ width: points.length * 6 }}>
          <div aria-hidden className="absolute inset-x-0 border-t border-border" style={{ top: `${zero}%` }} />
          {points.map((p, i) => {
            const height = (Math.abs(p.value) / span) * 100;
            return (
              <button
                key={p.name}
                type="button"
                aria-label={`${p.name} ${formatWon(p.value)}`}
                className="relative h-full min-w-1 flex-1 hover:bg-muted focus-visible:bg-muted"
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive(undefined)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(undefined)}
              >
                {p.value !== 0 && (
                  <span
                    aria-hidden
                    className={`absolute left-1/2 w-full max-w-10 -translate-x-1/2 bg-[#2a78d6] ${p.value > 0 ? "rounded-t" : "rounded-b"}`}
                    style={{ top: `${p.value > 0 ? zero - height : zero}%`, height: `${height}%` }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div aria-hidden className="flex justify-between text-xs text-muted-foreground">
        <span>{points[0]?.name}</span>
        {points.length > 1 && <span>{points.at(-1)?.name}</span>}
      </div>
    </figure>
  );
}
