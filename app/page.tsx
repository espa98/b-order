// P-01 서비스 소개·요금제. 요금제는 방문자에게 열린 public_plans()만 읽는다.
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { TRIAL_DAYS } from "@/lib/auth/signup";
import { formatWon } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

// A-07에서 한도를 바꾸면 바로 보여야 한다. 아래 try가 Next의 동적 렌더링 신호를 삼키지 않게 명시한다.
export const dynamic = "force-dynamic";

const n = (value: number) => value.toLocaleString("ko-KR");

/** 설정이 없거나 DB가 멈춰도 소개 화면은 열린다 */
async function publicPlans() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("public_plans");
    if (error) throw new Error(error.message);
    return data;
  } catch (error) {
    console.error("요금제 조회 실패", error);
    return [];
  }
}

export default async function Home() {
  const plans = await publicPlans();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-8 p-4">
      <header className="flex items-center justify-between">
        <p className="text-lg font-bold">B-ORDER</p>
        <Link href="/login" className="inline-flex min-h-11 min-w-11 items-center justify-center underline">로그인</Link>
      </header>

      <section className="flex flex-col items-start gap-3">
        <h1 className="text-2xl font-bold break-keep">독립서점을 위한 주문 관리</h1>
        <p className="break-keep">전화·DM·방문 주문을 한곳에서 받고, 재고와 입고, 손님 안내까지 이어서 처리합니다.</p>
        <ul className="list-disc pl-5 text-sm break-keep">
          <li>주문 상태와 수령 안내를 한 화면에서</li>
          <li>입고·재고 이력과 판매 통계</li>
          <li>서점마다 손님이 검색할 수 있는 공개 랜딩</li>
          <li>AI 도서 검색과 소개 글 초안</li>
        </ul>
        <Button asChild className="min-h-11"><Link href="/signup">무료로 시작</Link></Button>
        <p className="text-sm text-muted-foreground">가입하면 {TRIAL_DAYS}일 동안 체험할 수 있어요.</p>
      </section>

      {plans.length > 0 && (
        <section aria-labelledby="plans" className="flex flex-col gap-3">
          <h2 id="plans" className="text-lg font-bold">요금제</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {plans.map((p) => (
              <li key={p.id} className="flex flex-col gap-1 rounded-xl border p-4">
                <h3 className="font-semibold">{p.name}</h3>
                {/* 가격은 정해지기 전(0원)에는 숫자를 보이지 않는다 (Q-04) */}
                <p className="text-xl font-bold">{p.monthly_price > 0 ? `월 ${formatWon(p.monthly_price)}` : "가격 추후 안내"}</p>
                <p className="text-sm">계정 {n(p.max_members)}개</p>
                <p className="text-sm">등록 도서 {p.max_books === null ? "무제한" : `${n(p.max_books)}권`}</p>
                <p className="text-sm">월 AI 사용 {n(p.max_ai_per_month)}회</p>
                <p className="text-sm">월 주문 무제한</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="mt-auto flex gap-4 border-t pt-3 text-sm">
        <Link href="/terms" className="inline-flex min-h-11 items-center underline">이용약관</Link>
        <Link href="/privacy" className="inline-flex min-h-11 items-center underline">개인정보 처리 위탁</Link>
      </footer>
    </main>
  );
}
