import type { Metadata, Viewport } from "next";

// 서점 화면 공통: 홈 화면에 설치할 때 그 서점의 manifest를 쓴다(서비스 워커·캐시는 두지 않는다).
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const slug = (await params).slug.toLowerCase();
  return {
    manifest: `/s/${slug}/manifest.webmanifest`,
    icons: { apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true },
  };
}

export const viewport: Viewport = { themeColor: "#f6f2ea" };

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return children;
}
