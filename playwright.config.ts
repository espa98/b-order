import { defineConfig, devices } from "@playwright/test";

// 앱 서버가 보는 환경 변수. 목 서버(yes24-mock.mjs)가 키를 확인한다.
const appEnv = {
  YES24_BASE_URL: "http://127.0.0.1:4524/v1",
  YES24_API_KEY: "e2e-mock-key",
  GEMINI_BASE_URL: "http://127.0.0.1:4524/gemini/v1beta",
  GEMINI_API_KEY: "e2e-mock-key",
  RESEND_BASE_URL: "http://127.0.0.1:4524/resend",
  RESEND_API_KEY: "e2e-mock-key",
  // 결제는 돈이 오가지 않는 테스트 결제사로. 프로덕션 모드에서는 BILLING_ALLOW_MOCK=1이 있어야 켜진다.
  BILLING_PROVIDER: "mock",
  BILLING_ALLOW_MOCK: "1",
  BILLING_WEBHOOK_SECRET: "e2e-webhook-secret",
  // 프로덕션 모드에서는 키가 없으면 방문자 AI를 막는다. Cloudflare가 테스트용으로 공개한 항상 통과하는 키 쌍을 쓴다.
  TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
};

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  // 느린 첫 응답(콜드 스타트)에 여유를 둔다
  expect: { timeout: 15_000 },
  timeout: 60_000,
  globalSetup: "./e2e/clear-ranking-cache.ts",
  globalTeardown: "./e2e/clear-ranking-cache.ts",
  use: { baseURL: "http://localhost:3000" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-375", use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 812 } } },
  ],
  // 이미 떠 있는 dev 서버는 실제 예스24를 보고 있을 수 있어 재사용하지 않는다(3000번을 비우고 실행).
  webServer: [
    { command: "node e2e/yes24-mock.mjs", url: "http://127.0.0.1:4524/health", reuseExistingServer: false },
    {
      // 프로덕션 빌드로 띄운다. dev 서버는 처음 여는 화면을 그때그때 컴파일해서 병렬 실행이 15초 제한을 넘겼다.
      // NEXT_PUBLIC_* 값은 빌드 때 번들에 들어가므로 아래 env가 빌드에도 적용된다.
      command: "pnpm build && pnpm start",
      url: "http://localhost:3000",
      reuseExistingServer: false,
      timeout: 300_000,
      env: appEnv,
    },
    {
      // 예스24·Gemini 키가 무효인 두 번째 서버(S-11). 위에서 만든 빌드를 그대로 쓰므로 앞의 서버가 뜬 뒤에 시작한다.
      command: "pnpm exec next start -p 3001",
      url: "http://localhost:3001",
      reuseExistingServer: false,
      timeout: 120_000,
      env: { ...appEnv, YES24_API_KEY: "invalid-key", GEMINI_API_KEY: "invalid-key" },
    },
  ],
});
