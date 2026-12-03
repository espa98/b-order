// NEXT_PUBLIC_ 값은 빌드 때 문자열로 치환되므로 이름을 그대로 적어야 한다.
export function requireEnv(name: string, value: string | undefined): string {
  if (!value) throw new Error(`환경 변수 ${name}가 설정되지 않았습니다.`);
  return value;
}

export function publicSupabaseEnv() {
  return {
    url: requireEnv("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL),
    anonKey: requireEnv(
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    ),
  };
}
