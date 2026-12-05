import "server-only";

/**
 * Resend로 글자 메일을 보낸다. 실패해도 예외를 던지지 않고 false를 돌려준다(C-06).
 * 키가 없는 개발 환경에서는 내용을 서버 콘솔에 남겨 초대 링크를 확인할 수 있게 한다.
 */
export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV !== "production") console.info(`[mail 미발송] to=${to} subject=${subject}\n${text}`);
    return false;
  }
  try {
    const response = await fetch(`${process.env.RESEND_BASE_URL || "https://api.resend.com"}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.RESEND_FROM || "B-ORDER <onboarding@resend.dev>", to: [to], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    // 받는 주소·본문은 오류 로그에 남기지 않는다
    if (!response.ok) console.error(`메일 발송 실패: HTTP ${response.status}`);
    return response.ok;
  } catch (error) {
    console.error(`메일 발송 실패: ${error instanceof Error ? error.name : "unknown"}`);
    return false;
  }
}
