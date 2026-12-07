import Link from "next/link";

/** 약관 초안 틀. 법률 검토 전이라는 표시를 항상 함께 보여 준다(Q-10). */
export function LegalDocument({ title, sections }: { title: string; sections: [string, string[]][] }) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">{title}</h1>
      <p role="note" className="rounded-lg border border-warn-border bg-warn/50 p-3 text-sm text-warn-foreground">
        초안입니다. 법률 검토를 받기 전이며, 정식 시행 전에 내용이 바뀔 수 있습니다.
      </p>
      {sections.map(([heading, lines]) => (
        <section key={heading} className="flex flex-col gap-1">
          <h2 className="font-semibold">{heading}</h2>
          {lines.map((line) => <p key={line} className="text-sm break-keep">{line}</p>)}
        </section>
      ))}
      <Link href="/" className="inline-flex min-h-11 items-center text-sm underline">처음으로</Link>
    </main>
  );
}
