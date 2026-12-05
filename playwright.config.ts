import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  // dev 서버로 병렬 실행하면 처음 여는 화면의 컴파일이 기본 5초를 넘긴다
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
      command: "pnpm dev",
      url: "http://localhost:3000",
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        YES24_BASE_URL: "http://127.0.0.1:4524/v1",
        YES24_API_KEY: "e2e-mock-key",
        GEMINI_BASE_URL: "http://127.0.0.1:4524/gemini/v1beta",
        GEMINI_API_KEY: "e2e-mock-key",
        RESEND_BASE_URL: "http://127.0.0.1:4524/resend",
        RESEND_API_KEY: "e2e-mock-key",
        // 개발 환경에서 키가 없으면 봇 확인을 건너뛴다
        TURNSTILE_SECRET_KEY: "",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
      },
    },
  ],
});
