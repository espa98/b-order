import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // DSN은 공개 가능한 값이라 브라우저 번들에도 넣는다 (빌드 시점 값).
  env: { SENTRY_DSN: process.env.SENTRY_DSN ?? "" },
  // 로고 업로드(2MB 이하)가 서버 액션 기본 한도 1MB를 넘는다.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  // 발주서 PDF: pdfkit은 묶지 않고, 한글 글꼴 파일을 그 라우트의 배포 묶음에 넣는다.
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: {
    "/s/*/purchase-orders/*/pdf": ["./node_modules/pretendard/dist/public/static/alternative/Pretendard-{Regular,Bold}.ttf"],
  },
};

export default withSentryConfig(nextConfig, {
  silent: true,
  telemetry: false,
  // 소스맵 업로드는 SENTRY_AUTH_TOKEN을 설정한 환경에서만 한다.
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
});
