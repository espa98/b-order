/** 로그인 뒤 돌아갈 주소. 같은 사이트의 절대 경로만 허용한다(열린 리디렉트 방지). */
export function safeNext(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/")) return null;
  if (value.startsWith("//") || /[\\\s]/.test(value)) return null;
  return value;
}
