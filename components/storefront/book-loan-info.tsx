import Link from "next/link";
import { getBookLoanInfo } from "@/lib/data4library/server";
import { DATA4LIBRARY_URL, type BookLoanInfo } from "@/lib/data4library/types";

const n = (value: number) => value.toLocaleString("ko-KR");

/** 막대 한 줄. 너비는 가장 큰 값 대비 비율이다. */
function Bars({ label, rows, unit = "건" }: { label: string; rows: { key: string; count: number; note?: string }[]; unit?: string }) {
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <ul aria-label={label} className="flex flex-col gap-1 text-sm">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-2">
          <span className="text-muted-foreground">{r.key}</span>
          <span aria-hidden className="h-3 rounded bg-primary/70" style={{ width: `${Math.max((r.count / max) * 100, r.count > 0 ? 2 : 0)}%` }} />
          <span className="text-right tabular-nums">{n(r.count)}{unit}{r.note && <span className="text-xs text-muted-foreground"> {r.note}</span>}</span>
        </li>
      ))}
    </ul>
  );
}

function genderLine(info: BookLoanInfo) {
  const total = info.genders.reduce((sum, g) => sum + g.count, 0);
  if (total === 0) return null;
  return info.genders.map((g) => `${g.label} ${Math.round((g.count / total) * 100)}%`).join(" · ");
}

/** 도서 상세의 도서관 대출 정보 (방문자·멤버 공통, 서점 데이터는 읽지 않는다) */
export async function BookLoanInfoSection({ slug, base, isbn13 }: { slug: string; base: string; isbn13: string }) {
  const info = await getBookLoanInfo(slug, isbn13);
  if (!info) return null;
  const last = info.months.at(-1);
  const ageTotal = info.ages.reduce((sum, a) => sum + a.count, 0);
  const gender = genderLine(info);
  return (
    <section aria-labelledby="loan-info" className="flex flex-col gap-4">
      <h3 id="loan-info" className="font-bold">도서관 대출 정보</h3>
      <p className="text-sm">
        누적 <strong>{n(info.totalLoans)}회</strong> 대출
        {last && <> · {last.label} <strong>{n(last.count)}회</strong>{last.rank ? ` (그 달 ${last.rank}위)` : ""}</>}
      </p>
      {info.months.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-sm font-medium">월별 대출 (최근 12개월)</h4>
          <Bars label="월별 대출" rows={info.months.map((m) => ({ key: m.label, count: m.count }))} unit="회" />
        </div>
      )}
      {info.ages.length > 0 && ageTotal > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-sm font-medium">연령별 대출{gender && <span className="font-normal text-muted-foreground"> · {gender}</span>}</h4>
          <Bars label="연령별 대출" rows={info.ages.map((a) => ({ key: a.label, count: a.count, note: `${Math.round((a.count / ageTotal) * 100)}%` }))} unit="회" />
        </div>
      )}
      {info.coLoaned.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-sm font-medium">함께 대출된 도서</h4>
          <ul className="flex flex-col text-sm">
            {info.coLoaned.map((b) => (
              <li key={b.isbn13}>
                <Link href={`${base}/book/${b.isbn13}`} prefetch={false} className="inline-flex min-h-11 flex-wrap items-center gap-x-2 underline-offset-2 hover:underline">
                  <span className="font-medium break-keep">{b.title}</span>
                  <span className="text-muted-foreground">{[b.author, b.publisher].filter(Boolean).join(" · ")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        출처:{" "}
        <a href={DATA4LIBRARY_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">도서관 정보나루</a>
        {" "}· 전국 공공도서관 기준 · 하루 한 번 갱신
      </p>
    </section>
  );
}
