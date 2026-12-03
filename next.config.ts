import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // DSN은 공개 가능한 값이라 브라우저 번들에도 넣는다 (빌드 시점 값).
  env: { SENTRY_DSN: process.env.SENTRY_DSN ?? "" },
};

export default withSentryConfig(nextConfig, {
  silent: true,
  telemetry: false,
  // 소스맵 업로드는 SENTRY_AUTH_TOKEN을 설정한 환경에서만 한다.
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
});
