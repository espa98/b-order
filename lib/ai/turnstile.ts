// Cloudflare Turnstile 서버 확인. 방문자의 모든 AI 요청에 요구한다(2026-12-04 확정).

/**
 * 비밀 키가 없으면: 개발 환경에서는 확인을 건너뛰고, 운영 환경에서는 방문자 AI를 막는다.
 */
export async function verifyTurnstile({
  secret,
  token,
  ip,
  production,
  fetchImpl = fetch,
}: {
  secret: string | undefined;
  token: string | undefined;
  ip: string;
  production: boolean;
  fetchImpl?: typeof fetch;
}): Promise<boolean> {
  if (!secret) return !production;
  if (!token || token.length > 2048) return false;
  try {
    const response = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return ((await response.json()) as { success?: boolean }).success === true;
  } catch (error) {
    console.error("Turnstile 확인 실패", error);
    return false;
  }
}
