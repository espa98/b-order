export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-4 p-4">
      <h1 className="text-xl font-bold break-keep">{title}</h1>
      {children}
    </main>
  );
}

export const textLinkClass = "inline-flex min-h-11 min-w-11 items-center justify-center text-sm underline";
