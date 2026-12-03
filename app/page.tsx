import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-2 p-4">
      <p>B-ORDER 준비 중</p>
      <Link href="/login" className="inline-flex min-h-11 min-w-11 items-center justify-center underline">
        로그인
      </Link>
    </main>
  );
}
