import { expect, test } from "vitest";
import { generateMetadata, viewport } from "./layout";

test("서점 화면은 그 서점의 manifest와 iPhone 홈 화면 아이콘을 연결한다", async () => {
  const metadata = await generateMetadata({ params: Promise.resolve({ slug: "demo" }) });

  expect(metadata).toMatchObject({
    manifest: "/s/demo/manifest.webmanifest",
    icons: { apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true },
  });
});

test("설치한 앱의 상단 색은 바탕색과 같다", () => {
  expect(viewport?.themeColor).toBe("#f6f2ea");
});
