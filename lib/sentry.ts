/** DSN이 없으면 null: 호출하는 쪽은 Sentry를 초기화하지 않는다. */
export function sentryOptions(dsn: string | undefined) {
  if (!dsn) return null;
  return {
    dsn,
    // 고객 개인정보가 오류 로그에 남지 않게 한다 (기획서 7.2).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
      genAI: { inputs: false, outputs: false },
    },
    tracesSampleRate: 0,
  };
}
